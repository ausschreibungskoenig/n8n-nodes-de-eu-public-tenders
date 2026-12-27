import type { IDataObject } from 'n8n-workflow';

export const DEFAULT_ACTOR_ID = 'ausschreibungskoenig~de-eu-public-tenders-extractor';
export const APIFY_API_BASE_URL = 'https://api.apify.com/v2';

export type TenderSourceOption = 'bund' | 'ted';

export type SectorPreset =
	| 'all'
	| 'it_software'
	| 'construction'
	| 'consulting_security'
	| 'cleaning_facility'
	| 'health_medical'
	| 'custom';

export const SECTOR_CPV_PRESETS: Record<Exclude<SectorPreset, 'custom'>, string[]> = {
	all: [],
	it_software: ['72', '48'],
	construction: ['45', '71'],
	consulting_security: ['79'],
	cleaning_facility: ['90'],
	health_medical: ['33', '85'],
};

export interface TenderNodeParams {
	sources: TenderSourceOption[];
	sectorPreset: SectorPreset;
	customCpvPrefixes?: string;
	keywords?: string;
	keywordMode?: 'any' | 'all';
	region?: string;
	lookbackDays: number;
	onlyOpen: boolean;
	maxResults: number;
	pubDay?: string;
	minDaysUntilDeadline?: number;
	onlyActiveTenders?: boolean;
	enrichDeadlinesFromEforms?: boolean;
}

export interface ApifyActorInputPayload {
	sources: TenderSourceOption[];
	lookbackDays: number;
	onlyActiveTenders: boolean;
	enrichDeadlinesFromEforms: boolean;
	keywords: string[];
	keywordMode: 'any' | 'all';
	cpvPrefixes: string[];
	onlyOpen: boolean;
	maxResults: number;
	pubDay?: string;
	region?: string;
	minDaysUntilDeadline?: number;
}

export function splitCommaSeparated(raw?: string): string[] {
	if (!raw) return [];
	return Array.from(
		new Set(
			raw
				.split(/[,\n;]+/)
				.map((item) => item.trim())
				.filter((item) => item.length > 0),
		),
	);
}

export function resolveCpvPrefixes(
	sectorPreset: SectorPreset,
	customCpvPrefixes?: string,
): string[] {
	const rawList =
		sectorPreset === 'custom'
			? splitCommaSeparated(customCpvPrefixes)
			: [...(SECTOR_CPV_PRESETS[sectorPreset] ?? [])];

	return Array.from(
		new Set(
			rawList
				.map((code) => code.replace(/[^0-9]/g, ''))
				.filter((digits) => digits.length >= 2),
		),
	);
}

export function normalizeActorIdForUrl(rawActorId?: string): string {
	const trimmed = rawActorId?.trim();
	if (!trimmed) return DEFAULT_ACTOR_ID;
	// Apify API v2 erwartet "~" statt "/" zwischen Username und Actor-Name (z. B. user~actor-name)
	return trimmed.replace('/', '~');
}

export function buildApifySyncRunUrl(options: {
	actorId?: string;
	timeoutSecs?: number;
	memoryMbytes?: number;
}): string {
	const normalizedActorId = normalizeActorIdForUrl(options.actorId);
	const timeoutSecs = Math.min(300, Math.max(15, Math.floor(options.timeoutSecs ?? 120)));
	const memoryMbytes = [128, 256, 512, 1024].includes(options.memoryMbytes ?? 256)
		? (options.memoryMbytes ?? 256)
		: 256;

	const params = new URLSearchParams({
		format: 'json',
		clean: 'true',
		timeout: String(timeoutSecs),
		memory: String(memoryMbytes),
	});

	return `${APIFY_API_BASE_URL}/acts/${encodeURIComponent(normalizedActorId)}/run-sync-get-dataset-items?${params.toString()}`;
}

export function buildActorInputPayload(params: TenderNodeParams): ApifyActorInputPayload {
	const sources: TenderSourceOption[] =
		Array.isArray(params.sources) && params.sources.length > 0 ? params.sources : ['bund', 'ted'];

	const payload: ApifyActorInputPayload = {
		sources,
		lookbackDays: Math.min(30, Math.max(1, Math.floor(params.lookbackDays || 3))),
		onlyActiveTenders: params.onlyActiveTenders ?? true,
		enrichDeadlinesFromEforms: params.enrichDeadlinesFromEforms ?? true,
		keywords: splitCommaSeparated(params.keywords),
		keywordMode: params.keywordMode === 'all' ? 'all' : 'any',
		cpvPrefixes: resolveCpvPrefixes(params.sectorPreset, params.customCpvPrefixes),
		onlyOpen: Boolean(params.onlyOpen),
		maxResults: Math.min(5000, Math.max(1, Math.floor(params.maxResults || 25))),
	};

	const regionTrimmed = params.region?.trim();
	if (regionTrimmed) {
		payload.region = regionTrimmed;
	}

	const pubDayTrimmed = params.pubDay?.trim();
	if (pubDayTrimmed) {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(pubDayTrimmed)) {
			throw new Error(`Invalid pubDay "${pubDayTrimmed}". Expected format YYYY-MM-DD.`);
		}
		payload.pubDay = pubDayTrimmed;
	}

	if (
		typeof params.minDaysUntilDeadline === 'number' &&
		Number.isFinite(params.minDaysUntilDeadline) &&
		params.minDaysUntilDeadline >= 0
	) {
		payload.minDaysUntilDeadline = Math.floor(params.minDaysUntilDeadline);
	}

	return payload;
}

/**
 * Erzeugt flache, sofort in Google Sheets / Slack / CRM weiterverarbeitbare Felder,
 * während die ursprünglichen strukturierten Arrays erhalten bleiben.
 */
export function normalizeTenderItem(
	raw: IDataObject,
	flattenForTables = true,
): IDataObject {
	if (!flattenForTables) {
		return { ...raw };
	}

	const cpvList = Array.isArray(raw.cpvCodes)
		? raw.cpvCodes.map((v) => String(v)).filter(Boolean)
		: [];
	const nutsList = Array.isArray(raw.nutsCodes)
		? raw.nutsCodes.map((v) => String(v)).filter(Boolean)
		: [];
	const docList = Array.isArray(raw.documentUrls)
		? raw.documentUrls.map((v) => String(v)).filter(Boolean)
		: [];

	return {
		...raw,
		cpvCodesText: cpvList.join(', '),
		primaryCpv: cpvList[0] ?? '',
		nutsCodesText: nutsList.join(', '),
		primaryNuts: nutsList[0] ?? '',
		primaryDocumentUrl: docList[0] ?? '',
		documentUrlsText: docList.join(', '),
	};
}
