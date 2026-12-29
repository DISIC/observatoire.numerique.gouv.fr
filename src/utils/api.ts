import useSWR from 'swr';
import { ProcedureWithFields } from '@/types/procedure';
import { Edition, OldProcedure } from '@prisma/client';
import { ProcedureKind } from '@/pages/api/indicator-scores';
import {
	GetIndicatorEvolutionProps,
	IndicatorEvolutionResponse
} from '@/pages/api/indicator-evolution';
import { InterministerielScoresResponse } from '@/pages/api/interministeriel-scores';
import { RecordData } from './data-viz-client';

async function jsonFetcher(input: string) {
	const res = await fetch(input);
	if (!res.ok) throw new Error(`GET ${input} failed: ${res.status}`);
	return res.json();
}

function toSearchParams(params: Record<string, unknown>) {
	const entries: [string, string][] = [];
	for (const [key, value] of Object.entries(params)) {
		if (value !== undefined) {
			entries.push([key, String(value)]);
		}
	}
	return new URLSearchParams(entries);
}

type OldProceduresProps = {
	xwiki_edition?: string;
	search?: string;
	sort?: string;
	department?: string;
};
export function useOldProcedures(props: OldProceduresProps) {
	const searchUrl = toSearchParams(props);
	const { data, error, isLoading } = useSWR<OldProcedure[]>(
		props.xwiki_edition ? `/api/old-procedures?${searchUrl}` : null,
		jsonFetcher
	);

	return {
		data,
		isError: error,
		isLoading: (!error && !data) || isLoading
	};
}

export type ProceduresProps = {
	editionId?: string;
	search?: string;
	sort?: string;
	department?: string;
	administration?: string;
	administration_central?: string;
};
export function useProcedures(
	props: ProceduresProps,
	options: { enabled?: boolean } = {}
) {
	const { enabled = true } = options;
	const searchUrl = toSearchParams(props);
	const { data, error, isLoading } = useSWR<ProcedureWithFields[]>(
		enabled ? `/api/procedures?${searchUrl}` : null,
		jsonFetcher
	);

	return {
		data,
		isError: error,
		isLoading: (!error && !data) || isLoading
	};
}

export function useProcedureById(id: string) {
	const { data, error, isLoading } = useSWR<ProcedureWithFields>(
		id ? `/api/procedures?id=${id}` : null,
		jsonFetcher
	);

	return {
		data,
		isError: error,
		isLoading: (!error && !data) || isLoading
	};
}

export function useEditions() {
	const { data, error } = useSWR<Edition[]>(`/api/editions`, jsonFetcher);

	return {
		data,
		isError: error,
		isLoading: !error && !data
	};
}

type EditionProps = {
	id?: string;
	kind: 'id' | 'slug';
};

export function useEdition(props: EditionProps) {
	const { id, kind } = props;
	const { data, error } = useSWR<Edition>(
		id ? `/api/editions?id=${id}&kind=${kind}` : null,
		jsonFetcher
	);

	return {
		data,
		isError: error,
		isLoading: !error && !data
	};
}

export function useDepartments(
	kind: 'base' | 'old' = 'base',
	editionId: string | undefined
) {
	const { data, error, isLoading } = useSWR<string[]>(
		`/api/departments?kind=${kind}${
			editionId ? `&editionId=${editionId}` : ''
		}`,
		jsonFetcher
	);

	return {
		data: data || [],
		isError: error,
		isLoading: (!error && !data) || isLoading
	};
}

export function useAdministrations(editionId: string | undefined) {
	const { data, error, isLoading } = useSWR<string[]>(
		editionId ? `/api/administrations?editionId=${editionId}` : null,
		jsonFetcher
	);

	return {
		data: data || [],
		isError: error,
		isLoading: (!error && !data) || isLoading
	};
}

export function useProcedureGroupByKind({ kind }: { kind: ProcedureKind }) {
	const { data, error, isLoading } = useSWR<string[]>(
		`/api/procedure-group?kind=${kind}`,
		jsonFetcher
	);

	return {
		data: data || [],
		isError: error,
		isLoading: (!error && !data) || isLoading
	};
}

type IndicatorScoreByProcedureKindProps = {
	kind: ProcedureKind;
};

export function useIndicatorScoreByProcedureKind({
	kind
}: IndicatorScoreByProcedureKindProps) {
	const { data, error, isLoading } = useSWR<RecordData[]>(
		`/api/indicator-scores?kind=${kind}`,
		jsonFetcher
	);

	return {
		data: data || [],
		isError: error,
		isLoading: (!error && !data) || isLoading
	};
}

type IndicatorScoreByProcedureKindSlugProps = {
	kind: ProcedureKind;
	slug: string;
};

export function useIndicatorScoreByProcedureKindSlug({
	kind,
	slug
}: IndicatorScoreByProcedureKindSlugProps) {
	const { data, error, isLoading } = useSWR<RecordData>(
		slug ? `/api/indicator-scores?kind=${kind}&slug=${slug}` : null,
		jsonFetcher
	);

	return {
		data: data,
		isError: error,
		isLoading: (!error && !data) || isLoading
	};
}

export function useAdministrationsCentral(editionId?: string) {
	const { data, error, isLoading } = useSWR<string[]>(
		`/api/administrations-central${editionId ? `?editionId=${editionId}` : ''}`,
		jsonFetcher
	);

	return {
		data: data || [],
		isError: error,
		isLoading: (!error && !data) || isLoading
	};
}

export function useInterministerielScores() {
	const { data, error, isLoading } = useSWR<InterministerielScoresResponse>(
		'/api/interministeriel-scores',
		jsonFetcher
	);

	return {
		data: data || [],
		isError: error,
		isLoading: (!error && !data) || isLoading
	};
}

export function useIndicatorEvolution(
	props: GetIndicatorEvolutionProps,
	options: { enabled?: boolean } = {}
) {
	const { enabled = true } = options;
	const searchUrl = toSearchParams(props);
	const { data, error, isLoading } = useSWR<IndicatorEvolutionResponse>(
		enabled ? `/api/indicator-evolution?${searchUrl}` : null,
		jsonFetcher
	);

	return {
		data: data,
		isError: error,
		isLoading: (!error && !data) || isLoading
	};
}
