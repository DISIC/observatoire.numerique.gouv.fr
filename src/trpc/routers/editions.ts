import crypto from 'crypto';
import { deleteEdition } from '@/pages/api/editions';
import { Edition, Prisma } from '@prisma/client';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { protectedProcedure, router } from '../trpc';
import { fetchGristProcedures } from './grist';
import { prisma } from '@/utils/prisma';
import { invalidateServerCache } from '@/utils/server-cache';

const objectId = z.string().regex(/^[a-f\d]{24}$/i);

// Génère des identifiants 24 car. hexa croissants compatibles ObjectId (même format que schema.prisma)
function createMonotonicObjectIdGenerator() {
	const baseUs = Date.now() * 1000;
	let seq = 0;
	return () => {
		const tsHex = (baseUs + seq++).toString(16).padStart(13, '0');
		const randHex = crypto.randomBytes(6).toString('hex').slice(0, 11);
		return `${tsHex}${randHex}`;
	};
}

export const editions = router({
	getSummary: protectedProcedure
		.input(z.object({ id: objectId }))
		.query(async ({ input }) => {
			const edition = await prisma.edition.findUnique({
				where: { id: input.id }
			});

			if (!edition) {
				throw new TRPCError({
					code: 'NOT_FOUND',
					message: "Cette édition n'existe pas."
				});
			}

			const [procedures, currentEdition] = await Promise.all([
				prisma.procedure.findMany({
					where: { editionId: edition.id },
					select: { ministere: true, administration: true }
				}),
				prisma.edition.findFirst({
					orderBy: { created_at: 'desc' },
					select: { id: true }
				})
			]);

			return {
				edition,
				isCurrent: currentEdition?.id === edition.id,
				proceduresCount: procedures.length,
				ministeresCount: new Set(procedures.map(p => p.ministere)).size,
				administrationsCount: new Set(procedures.map(p => p.administration))
					.size
			};
		}),
	delete: protectedProcedure
		.input(z.object({ id: objectId }))
		.mutation(async ({ input }) => {
			try {
				await deleteEdition(input.id);
			} finally {
				invalidateServerCache();
			}
			return { success: true };
		}),
	publish: protectedProcedure
		.input(
			z
				.object({
					name: z.string().trim().min(1).max(200),
					start_date: z.coerce.date(),
					end_date: z.coerce.date(),
					gristEditionId: z.number(),
					version: z.number().int().min(1).max(1000)
				})
				.refine(data => data.end_date >= data.start_date, {
					message: 'end_date must be after start_date'
				})
		)
		.mutation(async ({ ctx, input }) => {
			const procedures = await fetchGristProcedures(
				ctx.payload,
				input.gristEditionId
			);

			if (!procedures.length) {
				throw new TRPCError({
					code: 'BAD_REQUEST',
					message: 'Aucune démarche trouvée dans Grist pour cette édition.'
				});
			}

			try {
				const edition = await prisma.$transaction(
					async tx => {
						const created = await tx.edition.create({
							data: {
								name: input.name,
								start_date: input.start_date,
								end_date: input.end_date,
								created_at: new Date(),
								version: input.version
							}
						});
						await bulkInsertProcedures(tx, created.id, procedures);
						return created;
					},
					{ timeout: 60_000 }
				);
				return { id: edition.id, proceduresCount: procedures.length };
			} catch (err) {
				if (
					err instanceof Prisma.PrismaClientKnownRequestError &&
					err.code === 'P2002'
				) {
					throw new TRPCError({
						code: 'CONFLICT',
						message: `Une édition nommée « ${input.name} » existe déjà.`
					});
				}
				throw err;
			} finally {
				invalidateServerCache();
			}
		}),
	republish: protectedProcedure
		.input(
			z.object({
				id: objectId,
				gristEditionId: z.number(),
				version: z.number()
			})
		)
		.mutation(async ({ ctx, input }) => {
			const edition = await prisma.edition.findUnique({
				where: { id: input.id }
			});

			if (!edition) {
				throw new TRPCError({
					code: 'NOT_FOUND',
					message: "Cette édition n'existe pas."
				});
			}

			// Récupère Grist avant toute suppression : en cas d'échec, l'édition reste intacte
			const procedures = await fetchGristProcedures(
				ctx.payload,
				input.gristEditionId
			);

			if (!procedures.length) {
				throw new TRPCError({
					code: 'BAD_REQUEST',
					message: 'Aucune démarche trouvée dans Grist pour cette édition.'
				});
			}

			try {
				return await republishEdition(edition, procedures, input.version);
			} finally {
				invalidateServerCache();
			}
		})
});

async function bulkInsertProcedures(
	tx: Prisma.TransactionClient,
	editionId: string,
	procedures: Awaited<ReturnType<typeof fetchGristProcedures>>
) {
	const nextId = createMonotonicObjectIdGenerator();
	const procedureRows: Prisma.ProcedureCreateManyInput[] = [];
	const fieldRows: Prisma.FieldCreateManyInput[] = [];

	for (const { id: _procId, fields, ...procedure } of procedures) {
		const procedureId = nextId();
		procedureRows.push({
			...procedure,
			id: procedureId,
			editionId
		});
		for (const { id: _fieldId, procedureId: _pid, ...field } of fields) {
			fieldRows.push({
				...field,
				id: nextId(),
				procedureId
			});
		}
	}

	await tx.procedure.createMany({ data: procedureRows });
	if (fieldRows.length > 0) {
		await tx.field.createMany({ data: fieldRows });
	}
}

async function republishEdition(
	edition: Edition,
	procedures: Awaited<ReturnType<typeof fetchGristProcedures>>,
	version: number
) {
	await prisma.$transaction(
		async tx => {
			// En premier : verrouille l'édition, une republication simultanée attend la fin de celle-ci
			await tx.edition.update({
				where: { id: edition.id },
				data: { version }
			});

			const existingProcedures = await tx.procedure.findMany({
				where: { editionId: edition.id },
				select: { id: true }
			});
			const existingIds = existingProcedures.map(p => p.id);

			if (existingIds.length > 0) {
				await tx.field.deleteMany({
					where: { procedureId: { in: existingIds } }
				});
				await tx.procedure.deleteMany({
					where: { id: { in: existingIds } }
				});
			}

			await bulkInsertProcedures(tx, edition.id, procedures);
		},
		{ timeout: 60_000 }
	);

	return { proceduresCount: procedures.length };
}
