import { NextApiRequest, NextApiResponse } from 'next';
import {
	setNoStoreHeaders,
	setPublicCacheHeaders
} from '@/utils/cache-headers';
import { IndicatorColor, IndicatorSlug, Prisma } from '@prisma/client';
import { z } from 'zod';
import {
	isJsonRequest,
	isValidObjectId,
	parseProcedureSort,
	verifyAuth
} from '@/utils/tools';
import { orderByNullsLikeMongo } from '@/utils/prisma-order';
import { prisma } from '@/utils/prisma';
import { cachedData, cacheKey } from '@/utils/data-cache';
import { getLastEdition } from '@/utils/editions-server';
import { invalidateServerCache } from '@/utils/server-cache';

export async function getProcedures(
	editionId?: string,
	search?: string,
	sort?: string,
	department?: string,
	administration?: string,
	administration_central?: string
) {
	let tmpEditionId = editionId;

	if (!tmpEditionId) {
		tmpEditionId = (await getLastEdition())?.id;
	}

	let whereRequest: Prisma.ProcedureWhereInput = {
		editionId: tmpEditionId || null,
		ministere: department && department !== 'all' ? department : undefined,
		administration:
			administration && administration !== 'all' ? administration : undefined,
		administration_central:
			administration_central && administration_central !== 'all'
				? administration_central
				: undefined
	};

	if (search)
		whereRequest.OR = [
			{ title: { contains: search, mode: 'insensitive' } },
			{ title_normalized: { contains: search, mode: 'insensitive' } },
			{ ministere: { contains: search, mode: 'insensitive' } },
			{ sousorg: { contains: search, mode: 'insensitive' } },
			{ administration: { contains: search, mode: 'insensitive' } }
		];

	// id en dernier : ordre stable entre ex æquo
	let orderBy: Prisma.ProcedureOrderByWithRelationInput[] = [
		orderByNullsLikeMongo('Procedure', 'volume', 'desc'),
		{ id: 'asc' }
	];

	if (sort) {
		const parsed = parseProcedureSort(sort);
		if (parsed) {
			orderBy = [
				orderByNullsLikeMongo('Procedure', parsed.field, parsed.direction),
				{ id: 'asc' }
			];
		}
	}

	const loadProcedures = () =>
		prisma.procedure.findMany({
			orderBy,
			where: whereRequest,
			include: { fields: { orderBy: { id: 'asc' } } }
		});

	// Cache serveur uniquement hors recherche libre pour éviter la pollution du cache
	if (!search) {
		return cachedData(
			cacheKey('procedures', {
				editionId: tmpEditionId || null,
				sort: sort || null,
				department: department && department !== 'all' ? department : null,
				administration:
					administration && administration !== 'all' ? administration : null,
				administration_central:
					administration_central && administration_central !== 'all'
						? administration_central
						: null
			}),
			loadProcedures
		);
	}

	return loadProcedures();
}

export async function getProcedureById(id: string) {
	const procedure = await prisma.procedure.findUnique({
		where: { id },
		include: { fields: { orderBy: { id: 'asc' } } }
	});
	return procedure;
}

const objectIdString = z.string().refine(value => isValidObjectId(value), {
	message: 'Invalid ObjectId'
});

const fieldInputSchema = z
	.object({
		id: z.string().optional(),
		procedureId: z.string().optional(),
		slug: z.nativeEnum(IndicatorSlug),
		label: z.string(),
		value: z.string().nullable().optional(),
		color: z.nativeEnum(IndicatorColor),
		noBackground: z.boolean().nullable().optional(),
		goalReached: z.boolean().nullable().optional()
	})
	.strict();

const procedureFieldsSchema = {
	grist_identifier: z.number().int().nullable().optional(),
	jdma_identifier: z.number().int().nullable().optional(),
	title: z.string().trim().min(1).max(500),
	title_normalized: z.string().trim().min(1).max(500),
	ministere: z.string().max(500),
	administration: z.string().max(500),
	administration_central: z.string().max(500).nullable().optional(),
	sousorg: z.string().max(500),
	volume: z.number().int().nullable().optional(),
	noJdma: z.boolean(),
	editionId: objectIdString,
	fields: z.array(fieldInputSchema).max(50)
};

const createProcedureSchema = z
	.object({
		id: z.string().optional(),
		...procedureFieldsSchema
	})
	.strict();

const updateProcedureSchema = z
	.object({
		...procedureFieldsSchema,
		fields: z.array(fieldInputSchema).max(50).optional()
	})
	.partial()
	.strict();

type CreateProcedureInput = z.infer<typeof createProcedureSchema>;
type UpdateProcedureInput = z.infer<typeof updateProcedureSchema>;

export async function createProcedure(data: CreateProcedureInput) {
	const { id: _id, editionId, fields, ...rest } = data;
	const createFields = fields.map(
		({ id: _fieldId, procedureId: _procedureId, ...field }) => field
	);
	const procedure = await prisma.procedure.create({
		data: {
			...rest,
			edition: { connect: { id: editionId } },
			fields: { create: createFields }
		},
		include: { fields: { orderBy: { id: 'asc' } } }
	});
	return procedure;
}

export async function updateProcedure(id: string, data: UpdateProcedureInput) {
	const { editionId, fields, ...rest } = data;
	const createFields = fields?.map(
		({ id: _fieldId, procedureId: _procedureId, ...field }) => field
	);

	return prisma.$transaction(async tx => {
		if (createFields !== undefined) {
			await tx.field.deleteMany({ where: { procedureId: id } });
		}
		return tx.procedure.update({
			where: { id },
			data: {
				...rest,
				...(editionId ? { edition: { connect: { id: editionId } } } : {}),
				...(createFields !== undefined
					? { fields: { create: createFields } }
					: {})
			},
			include: { fields: { orderBy: { id: 'asc' } }, edition: true }
		});
	});
}

function sendProcedureWriteError(
	res: NextApiResponse,
	method: string,
	err: unknown
) {
	if (err instanceof Prisma.PrismaClientKnownRequestError) {
		if (err.code === 'P2025') {
			return res.status(404).json({ message: 'Not found' });
		}
		if (err.code === 'P2003') {
			return res.status(400).json({ message: 'Invalid reference' });
		}
	}
	console.error(`${method} /api/procedures failed:`, err);
	return res.status(500).json({ message: 'Internal error' });
}

export default async function handler(
	req: NextApiRequest,
	res: NextApiResponse
) {
	setNoStoreHeaders(res);
	const protectedMethods = ['POST', 'PUT', 'DELETE']; // You can customize this per route
	const isAuthorized = await verifyAuth(req, { protectedMethods });
	if (!isAuthorized && protectedMethods.includes(req.method || '')) {
		return res.status(401).json({ message: 'Unauthorized' });
	}

	if (['POST', 'PUT'].includes(req.method || '') && !isJsonRequest(req)) {
		return res.status(415).json({ message: 'Unsupported Media Type' });
	}

	if (req.method === 'GET') {
		const {
			id,
			editionId,
			search,
			sort,
			department,
			administration,
			administration_central
		} = req.query;
		try {
			if (id !== undefined) {
				if (!isValidObjectId(id)) {
					return res.status(400).json({ message: 'Invalid id' });
				}
				const procedure = await getProcedureById(id);
				setPublicCacheHeaders(res);
				return res.status(200).json(procedure);
			}
			if (editionId !== undefined && !isValidObjectId(editionId)) {
				return res.status(400).json({ message: 'Invalid editionId' });
			}
			const procedures = await getProcedures(
				editionId as string | undefined,
				typeof search === 'string' ? search : undefined,
				typeof sort === 'string' ? sort : undefined,
				typeof department === 'string' ? department : undefined,
				typeof administration === 'string' ? administration : undefined,
				typeof administration_central === 'string'
					? administration_central
					: undefined
			);
			setPublicCacheHeaders(res);
			return res.status(200).json(procedures);
		} catch (err) {
			console.error('GET /api/procedures failed:', err);
			return res.status(500).json({ message: 'Internal error' });
		}
	} else if (req.method === 'POST') {
		const parsed = createProcedureSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ message: 'Invalid body' });
		}
		try {
			const procedure = await createProcedure(parsed.data);
			// Import Grist : les agrégats sont à recalculer
			invalidateServerCache();
			return res.status(201).json(procedure);
		} catch (err) {
			return sendProcedureWriteError(res, req.method, err);
		}
	} else if (req.method === 'PUT') {
		const { id } = req.query;
		if (!isValidObjectId(id)) {
			return res.status(400).json({ message: 'Invalid id' });
		}
		const parsed = updateProcedureSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ message: 'Invalid body' });
		}
		try {
			const procedure = await updateProcedure(id, parsed.data);
			invalidateServerCache();
			return res.status(200).json(procedure);
		} catch (err) {
			return sendProcedureWriteError(res, req.method, err);
		}
	} else {
		res.status(400).json({ message: 'Unsupported method' });
	}
}
