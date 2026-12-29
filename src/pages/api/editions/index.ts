import { NextApiRequest, NextApiResponse } from 'next';
import { Edition, Prisma } from '@prisma/client';
import { z } from 'zod';
import {
	desufligyText,
	isJsonRequest,
	isValidObjectId,
	verifyAuth
} from '@/utils/tools';
import {
	setNoStoreHeaders,
	setPublicCacheHeaders
} from '@/utils/cache-headers';
import { cachedData, cacheKey } from '@/utils/data-cache';
import { prisma } from '@/utils/prisma';
import { invalidateServerCache } from '@/utils/server-cache';

export async function getEditions() {
	return cachedData('editions:list', () =>
		prisma.edition.findMany({
			orderBy: [
				{
					created_at: 'desc'
				}
			]
		})
	);
}

export async function getEditionById(id: string) {
	return cachedData(cacheKey('edition:id', id), () =>
		prisma.edition.findUnique({
			where: { id }
		})
	);
}

export async function getEditionBySlug(slug: string) {
	const normalized = desufligyText(slug);
	return cachedData(cacheKey('edition:slug', normalized.toLowerCase()), () =>
		prisma.edition.findFirst({
			where: {
				name: {
					contains: normalized,
					mode: 'insensitive'
				}
			}
		})
	);
}

export async function getCurrentEdition() {
	return cachedData('edition:current', () =>
		prisma.edition.findFirst({
			orderBy: [
				{
					created_at: 'desc'
				}
			]
		})
	);
}

export async function createEdition(data: Omit<Edition, 'id'>) {
	const edition = await prisma.edition.create({
		data
	});
	invalidateServerCache();
	return edition;
}

export async function updateEdition(
	id: string,
	data: Partial<Omit<Edition, 'id'>>
) {
	const edition = await prisma.edition.update({
		where: { id },
		data
	});
	// Effet immédiat sur cette instance ; les autres suivent la version des données (cf. data-cache)
	invalidateServerCache();
	return edition;
}

// Supprime dans l'ordre Field > Procedure > Edition dans une transaction
export async function deleteEdition(id: string) {
	const edition = await prisma.$transaction(async tx => {
		const procedures = await tx.procedure.findMany({
			where: { editionId: id },
			select: { id: true }
		});
		const procedureIds = procedures.map(procedure => procedure.id);

		await tx.field.deleteMany({
			where: { procedureId: { in: procedureIds } }
		});
		await tx.procedure.deleteMany({
			where: { id: { in: procedureIds } }
		});
		return tx.edition.delete({
			where: { id }
		});
	});
	invalidateServerCache();
	return edition;
}

const editionFields = {
	name: z.string().trim().min(1).max(200),
	start_date: z.coerce.date(),
	end_date: z.coerce.date(),
	created_at: z.coerce.date(),
	version: z.number().int().min(1).max(1000)
};

const createEditionSchema = z
	.object({
		...editionFields,
		created_at: editionFields.created_at.optional(),
		version: editionFields.version.optional()
	})
	.strict()
	.refine(data => data.end_date >= data.start_date, {
		message: 'end_date must be after start_date'
	});

const updateEditionSchema = z
	.object(editionFields)
	.partial()
	.strict()
	.refine(data => Object.keys(data).length > 0, {
		message: 'Empty update'
	});

const sendWriteError = (
	res: NextApiResponse,
	method: string | undefined,
	err: unknown
) => {
	if (
		err instanceof Prisma.PrismaClientKnownRequestError &&
		['P2002', 'P2003', 'P2025'].includes(err.code)
	) {
		return res.status(400).json({ message: 'Invalid request' });
	}
	console.error(`${method} /api/editions failed:`, err);
	return res.status(500).json({ message: 'Internal error' });
};

export default async function handler(
	req: NextApiRequest,
	res: NextApiResponse
) {
	setNoStoreHeaders(res);
	const protectedMethods = ['POST', 'PUT', 'DELETE'];
	const isAuthorized = await verifyAuth(req, { protectedMethods });
	if (!isAuthorized && protectedMethods.includes(req.method || '')) {
		return res.status(401).json({ message: 'Unauthorized' });
	}

	if (['POST', 'PUT'].includes(req.method || '') && !isJsonRequest(req)) {
		return res.status(415).json({ message: 'Unsupported Media Type' });
	}

	if (req.method === 'GET') {
		const { id, kind } = req.query;
		try {
			if (id !== undefined) {
				if (typeof id !== 'string') {
					return res.status(400).json({ message: 'Invalid id' });
				}
				if (id === 'current') {
					const edition = await getCurrentEdition();
					setPublicCacheHeaders(res);
					return res.status(200).json(edition);
				}
				if (kind === 'id') {
					if (!isValidObjectId(id)) {
						return res.status(400).json({ message: 'Invalid id' });
					}
					const edition = await getEditionById(id);
					setPublicCacheHeaders(res);
					return res.status(200).json(edition);
				}
				const edition = await getEditionBySlug(id);
				setPublicCacheHeaders(res);
				return res.status(200).json(edition);
			}
			// Pas de cache HTTP : la liste sert aussi à l'administration, qui doit voir ses changements
			const editions = await getEditions();
			return res.status(200).json(editions);
		} catch (err) {
			console.error('GET /api/editions failed:', err);
			return res.status(500).json({ message: 'Internal error' });
		}
	} else if (req.method === 'POST') {
		const parsed = createEditionSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ message: 'Invalid body' });
		}
		try {
			const { created_at, ...data } = parsed.data;
			const edition = await createEdition({
				...data,
				created_at: created_at ?? new Date(),
				version: data.version ?? 2
			});
			return res.status(201).json(edition);
		} catch (err) {
			return sendWriteError(res, req.method, err);
		}
	} else if (req.method === 'PUT') {
		const { id } = req.query;
		if (!isValidObjectId(id)) {
			return res.status(400).json({ message: 'Invalid id' });
		}
		const parsed = updateEditionSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ message: 'Invalid body' });
		}
		try {
			const edition = await updateEdition(id, parsed.data);
			return res.status(200).json(edition);
		} catch (err) {
			return sendWriteError(res, req.method, err);
		}
	} else if (req.method === 'DELETE') {
		const { id } = req.query;
		if (!isValidObjectId(id)) {
			return res.status(400).json({ message: 'Invalid id' });
		}
		try {
			const edition = await deleteEdition(id);
			return res.status(200).json(edition);
		} catch (err) {
			return sendWriteError(res, req.method, err);
		}
	} else {
		res.status(400).json({ message: 'Unsupported method' });
	}
}
