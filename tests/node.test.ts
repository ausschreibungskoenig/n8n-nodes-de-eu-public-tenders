import type { IDataObject, IExecuteFunctions, INode } from 'n8n-workflow';
import { describe, expect, it, vi } from 'vitest';
import { DeEuPublicTendersApifyApi } from '../credentials/DeEuPublicTendersApifyApi.credentials';
import { DeEuPublicTenders } from '../nodes/DeEuPublicTenders/DeEuPublicTenders.node';
import {
	buildActorInputPayload,
	buildApifySyncRunUrl,
	DEFAULT_ACTOR_ID,
	normalizeActorIdForUrl,
	normalizeTenderItem,
	resolveCpvPrefixes,
} from '../nodes/DeEuPublicTenders/helpers';

function createMockExecuteContext(options: {
	params?: Record<string, unknown>;
	continueOnFail?: boolean;
	httpResponse?: unknown;
	httpError?: Error;
	inputItems?: number;
}) {
	const params: Record<string, unknown> = {
		sources: ['bund', 'ted'],
		sectorPreset: 'it_software',
		keywords: 'Software, Cloud, KI',
		keywordMode: 'any',
		region: 'Berlin',
		lookbackDays: 3,
		onlyOpen: true,
		maxResults: 10,
		additionalOptions: {},
		...(options.params ?? {}),
	};

	const httpMock = vi.fn(async () => {
		if (options.httpError) throw options.httpError;
		return options.httpResponse ?? [];
	});

	const mockNode: INode = {
		id: 'test-node-id',
		name: 'DE & EU Public Tenders',
		type: 'n8n-nodes-de-eu-public-tenders.deEuPublicTenders',
		typeVersion: 1,
		position: [0, 0],
		parameters: {},
	};

	const inputItems = Array.from({ length: options.inputItems ?? 1 }, () => ({ json: {} }));

	const ctx = {
		getInputData: () => inputItems,
		getNodeParameter: (name: string, _index: number, fallback?: unknown) =>
			name in params ? params[name] : fallback,
		getNode: () => mockNode,
		continueOnFail: () => Boolean(options.continueOnFail),
		helpers: {
			httpRequestWithAuthentication: httpMock,
		},
	} as unknown as IExecuteFunctions;

	return { ctx, httpMock };
}

describe('DeEuPublicTendersApifyApi Credential', () => {
	it('definiert Bearer-Header und offiziellen /v2/users/me Test-Endpunkt', () => {
		const cred = new DeEuPublicTendersApifyApi();
		expect(cred.name).toBe('deEuPublicTendersApifyApi');
		expect(cred.authenticate.properties.headers?.Authorization).toBe(
			'=Bearer {{$credentials.apiToken}}',
		);
		expect(cred.test.request.baseURL).toBe('https://api.apify.com');
		expect(cred.test.request.url).toBe('/v2/users/me');
	});
});

describe('Helpers: Branchen-Presets, Payload-Bau & URL-Generierung', () => {
	it('löst alle Branchen-Presets und eigene CPV-Präfixe sauber auf', () => {
		expect(resolveCpvPrefixes('all')).toEqual([]);
		expect(resolveCpvPrefixes('it_software')).toEqual(['72', '48']);
		expect(resolveCpvPrefixes('construction')).toEqual(['45', '71']);
		expect(resolveCpvPrefixes('consulting_security')).toEqual(['79']);
		expect(resolveCpvPrefixes('cleaning_facility')).toEqual(['90']);
		expect(resolveCpvPrefixes('health_medical')).toEqual(['33', '85']);
		expect(resolveCpvPrefixes('custom', '72-0, 48000000; 302, x')).toEqual([
			'720',
			'48000000',
			'302',
		]);
	});

	it('baut einen validen Apify Actor-Input-Payload inklusive optionaler Felder', () => {
		const payload = buildActorInputPayload({
			sources: ['bund'],
			sectorPreset: 'it_software',
			keywords: 'Cloud, Software, Cloud',
			keywordMode: 'all',
			region: 'München',
			lookbackDays: 5,
			onlyOpen: true,
			maxResults: 20,
			pubDay: '2026-12-24',
			minDaysUntilDeadline: 7,
		});

		expect(payload).toEqual({
			sources: ['bund'],
			lookbackDays: 5,
			onlyActiveTenders: true,
			enrichDeadlinesFromEforms: true,
			keywords: ['Cloud', 'Software'],
			keywordMode: 'all',
			cpvPrefixes: ['72', '48'],
			onlyOpen: true,
			maxResults: 20,
			region: 'München',
			pubDay: '2026-12-24',
			minDaysUntilDeadline: 7,
		});
	});

	it('lehnt ungültiges pubDay-Format frühzeitig ab', () => {
		expect(() =>
			buildActorInputPayload({
				sources: ['bund'],
				sectorPreset: 'all',
				lookbackDays: 2,
				onlyOpen: true,
				maxResults: 10,
				pubDay: '24.12.2026',
			}),
		).toThrow(/YYYY-MM-DD/);
	});

	it('normalisiert Actor-IDs (/ -> ~) und baut korrekte run-sync-get-dataset-items URL', () => {
		expect(normalizeActorIdForUrl()).toBe(DEFAULT_ACTOR_ID);
		expect(
			normalizeActorIdForUrl('ausschreibungskoenig/de-eu-public-tenders-extractor'),
		).toBe('ausschreibungskoenig~de-eu-public-tenders-extractor');

		const url = buildApifySyncRunUrl({ timeoutSecs: 90, memoryMbytes: 256 });
		expect(url).toContain(
			'https://api.apify.com/v2/acts/ausschreibungskoenig~de-eu-public-tenders-extractor/run-sync-get-dataset-items?',
		);
		expect(url).toContain('timeout=90');
		expect(url).toContain('memory=256');
		expect(url).toContain('format=json');
		expect(url).toContain('clean=true');
	});

	it('flacht Array-Felder für Google Sheets / CRM ab und behält Originalfelder bei', () => {
		const normalized = normalizeTenderItem(
			{
				id: '123-01',
				title: 'Cloud Hosting',
				cpvCodes: ['72000000', '48000000'],
				nutsCodes: ['DE300'],
				documentUrls: ['https://example.de/doc1', 'https://example.de/doc2'],
			},
			true,
		);

		expect(normalized.cpvCodesText).toBe('72000000, 48000000');
		expect(normalized.primaryCpv).toBe('72000000');
		expect(normalized.nutsCodesText).toBe('DE300');
		expect(normalized.primaryNuts).toBe('DE300');
		expect(normalized.primaryDocumentUrl).toBe('https://example.de/doc1');
		expect(normalized.cpvCodes).toEqual(['72000000', '48000000']);
	});
});

describe('DeEuPublicTenders Node execute()', () => {
	it('sendet erwarteten Payload an Apify Sync-Endpoint und liefert flache Output-Items mit pairedItem', async () => {
		const node = new DeEuPublicTenders();
		const sampleResponse: IDataObject[] = [
			{
				id: '21615b94-01',
				source: 'bund-oeffentlichevergabe',
				title: 'Confluence - NRW Connect extern',
				buyerName: 'IT.NRW',
				cpvCodes: ['48000000'],
				nutsCodes: ['DEA11'],
				submissionDeadline: '2026-12-29T08:00:00+01:00',
				noticeUrl: 'https://oeffentlichevergabe.de/ui/de/notices/21615b94',
				documentUrls: ['https://evergabe.nrw.de/doc'],
				license: 'CC0 1.0 Universal',
			},
		];

		const { ctx, httpMock } = createMockExecuteContext({ httpResponse: sampleResponse });
		const [output] = await node.execute.call(ctx);

		expect(httpMock).toHaveBeenCalledTimes(1);
		expect(httpMock).toHaveBeenCalledWith(
			'deEuPublicTendersApifyApi',
			expect.objectContaining({
				method: 'POST',
				json: true,
				body: expect.objectContaining({
					sources: ['bund', 'ted'],
					cpvPrefixes: ['72', '48'],
					keywords: ['Software', 'Cloud', 'KI'],
					region: 'Berlin',
					onlyOpen: true,
					maxResults: 10,
				}),
			}),
		);

		expect(output).toHaveLength(1);
		expect(output?.[0]?.json.title).toBe('Confluence - NRW Connect extern');
		expect(output?.[0]?.json.primaryCpv).toBe('48000000');
		expect(output?.[0]?.pairedItem).toEqual({ item: 0 });
	});

	it('wirft bei HTTP-Fehler ohne continueOnFail einen klaren NodeApiError', async () => {
		const node = new DeEuPublicTenders();
		const { ctx } = createMockExecuteContext({
			continueOnFail: false,
			httpError: new Error('Request failed with status code 401'),
		});

		await expect(node.execute.call(ctx)).rejects.toThrow(/401/);
	});

	it('gibt bei continueOnFail=true ein sauberes Fehler-Item statt Workflow-Abbruch zurück', async () => {
		const node = new DeEuPublicTenders();
		const { ctx } = createMockExecuteContext({
			continueOnFail: true,
			httpError: new Error('Apify upstream timeout'),
		});

		const [output] = await node.execute.call(ctx);
		expect(output).toHaveLength(1);
		expect(output?.[0]?.json).toEqual({ error: 'Apify upstream timeout' });
		expect(output?.[0]?.pairedItem).toEqual({ item: 0 });
	});
});
