import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import {
	buildActorInputPayload,
	buildApifySyncRunUrl,
	DEFAULT_ACTOR_ID,
	normalizeTenderItem,
	type SectorPreset,
	type TenderSourceOption,
} from './helpers';

export class DeEuPublicTenders implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'DE & EU Public Tenders',
		name: 'deEuPublicTenders',
		icon: 'file:deEuPublicTenders.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["sectorPreset"] === "all" ? "Alle Branchen" : $parameter["sectorPreset"]}} ({{$parameter["maxResults"]}} max)',
		description:
			'Fetch German (oeffentlichevergabe.de CC0 1.0) & EU TED v3 public procurement tenders (Öffentliche Ausschreibungen) with eForms deadlines via Apify',
		defaults: {
			name: 'DE & EU Public Tenders',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'deEuPublicTendersApifyApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Get Public Tenders (Ausschreibungen abrufen)',
						value: 'getTenders',
						description:
							'Fetch validated, cross-source deduplicated German & EU public tenders with eForms deadlines',
						action: 'Get German and EU public tenders',
					},
				],
				default: 'getTenders',
			},
			{
				displayName: 'Data Sources (Datenquellen)',
				name: 'sources',
				type: 'multiOptions',
				options: [
					{
						name: 'Bund – oeffentlichevergabe.de (CC0 1.0)',
						value: 'bund',
					},
					{
						name: 'EU TED v3 – Germany (EU Open Data)',
						value: 'ted',
					},
				],
				default: ['bund', 'ted'],
				required: true,
				description:
					'Official API-key-free Open Data sources queried by the Apify Actor (cross-source duplicates are automatically removed)',
			},
			{
				displayName: 'Industry / Sector Preset (Branchen-Vorauswahl)',
				name: 'sectorPreset',
				type: 'options',
				options: [
					{
						name: 'Alle Branchen (keine CPV-Einschränkung)',
						value: 'all',
					},
					{
						name: 'IT, Software, Cloud & KI (CPV 72, 48)',
						value: 'it_software',
					},
					{
						name: 'Bau, Architektur & Ingenieurwesen (CPV 45, 71)',
						value: 'construction',
					},
					{
						name: 'Beratung, Recht, Audit & Sicherheit (CPV 79)',
						value: 'consulting_security',
					},
					{
						name: 'Reinigung, Facility & Entsorgung (CPV 90)',
						value: 'cleaning_facility',
					},
					{
						name: 'Medizin, Pharma & Labor (CPV 33, 85)',
						value: 'health_medical',
					},
					{
						name: 'Eigene CPV-Präfixe eingeben (Custom)',
						value: 'custom',
					},
				],
				default: 'all',
				description:
					'Select a common procurement sector preset or specify your own CPV code prefixes',
			},
			{
				displayName: 'Custom CPV Prefixes (Eigene CPV-Codes)',
				name: 'customCpvPrefixes',
				type: 'string',
				displayOptions: {
					show: {
						sectorPreset: ['custom'],
					},
				},
				default: '72, 48',
				placeholder: 'e.g. 72, 48, 302',
				description:
					'Comma-separated CPV code prefixes (digits only, minimum 2 digits per prefix)',
			},
			{
				displayName: 'Keywords (Stichwörter)',
				name: 'keywords',
				type: 'string',
				default: '',
				placeholder: 'e.g. Software, Cloud, KI, Cyber, Barrierefreiheit',
				description:
					'Optional comma-separated keywords matched against title, description, contracting authority, region, and CPV codes',
			},
			{
				displayName: 'Keyword Matching Mode',
				name: 'keywordMode',
				type: 'options',
				options: [
					{
						name: 'Any Keyword (OR / ODER)',
						value: 'any',
					},
					{
						name: 'All Keywords (AND / UND)',
						value: 'all',
					},
				],
				default: 'any',
				description: 'Whether a tender must match at least one keyword or all keywords',
			},
			{
				displayName: 'Region / City / NUTS Code',
				name: 'region',
				type: 'string',
				default: '',
				placeholder: 'e.g. Berlin, München, DE3, DEA11',
				description:
					'Optional case-insensitive filter matching city, postal code, NUTS region code, or contracting authority',
			},
			{
				displayName: 'Lookback Days (Rückblick in Tagen)',
				name: 'lookbackDays',
				type: 'number',
				typeOptions: {
					minValue: 1,
					maxValue: 14,
				},
				default: 3,
				description:
					'Number of past days to query from yesterday (automatically covers weekends and German holidays)',
			},
			{
				displayName: 'Only Open Deadlines (Nur offene Fristen)',
				name: 'onlyOpen',
				type: 'boolean',
				default: true,
				description:
					'Whether to exclude notices whose submission deadline has already passed',
			},
			{
				displayName: 'Max Results (Budget Guard)',
				name: 'maxResults',
				type: 'number',
				typeOptions: {
					minValue: 1,
					maxValue: 1000,
				},
				default: 25,
				description:
					'Hard limit applied BEFORE Apify Pay-Per-Event charging so you never exceed your budget',
			},
			{
				displayName: 'Additional Options',
				name: 'additionalOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Custom Actor ID',
						name: 'customActorId',
						type: 'string',
						default: DEFAULT_ACTOR_ID,
						description:
							'Override the Apify Actor ID or username~actor-name (defaults to the official auschreibungskoenig~de-eu-public-tenders-extractor)',
					},
					{
						displayName: 'Enrich Deadlines From eForms XML',
						name: 'enrichDeadlinesFromEforms',
						type: 'boolean',
						default: true,
						description:
							'Whether to enrich German OCDS exports with real BT-131/BT-1311 submission deadlines from eForms XML',
					},
					{
						displayName: 'Flatten Fields for Tables (Google Sheets / CRM)',
						name: 'flattenForTables',
						type: 'boolean',
						default: true,
						description:
							'Whether to add flat string columns (cpvCodesText, primaryCpv, nutsCodesText, primaryDocumentUrl) alongside arrays',
					},
					{
						displayName: 'Memory Limit (MB)',
						name: 'memoryMbytes',
						type: 'options',
						options: [
							{ name: '128 MB', value: 128 },
							{ name: '256 MB (Recommended)', value: 256 },
							{ name: '512 MB', value: 512 },
						],
						default: 256,
						description:
							'Memory allocated to the HTTP-first Apify Actor run (256 MB is optimal)',
					},
					{
						displayName: 'Minimum Days Until Deadline',
						name: 'minDaysUntilDeadline',
						type: 'number',
						typeOptions: {
							minValue: 0,
							maxValue: 365,
						},
						default: 0,
						description:
							'Keep only tenders with at least this many days remaining until their deadline (0 disables extra minimum)',
					},
					{
						displayName: 'Only Active Tenders',
						name: 'onlyActiveTenders',
						type: 'boolean',
						default: true,
						description:
							'Whether to exclude contract award notices (Zuschlagsbekanntmachungen) and modifications',
					},
					{
						displayName: 'Publication Day (YYYY-MM-DD)',
						name: 'pubDay',
						type: 'string',
						default: '',
						placeholder: '2026-12-24',
						description:
							'Optional start date for Bund export (must be strictly before today in Europe/Berlin)',
					},
					{
						displayName: 'Request Timeout (Seconds)',
						name: 'timeoutSecs',
						type: 'number',
						typeOptions: {
							minValue: 15,
							maxValue: 300,
						},
						default: 120,
						description:
							'Maximum time to wait for the synchronous Apify Actor run (typical runs take 5–10 seconds)',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let itemIndex = 0; itemIndex < items.length; itemIndex += 1) {
			try {
				const sources = this.getNodeParameter(
					'sources',
					itemIndex,
					['bund', 'ted'],
				) as TenderSourceOption[];
				const sectorPreset = this.getNodeParameter(
					'sectorPreset',
					itemIndex,
					'all',
				) as SectorPreset;
				const customCpvPrefixes =
					sectorPreset === 'custom'
						? (this.getNodeParameter('customCpvPrefixes', itemIndex, '') as string)
						: undefined;
				const keywords = this.getNodeParameter('keywords', itemIndex, '') as string;
				const keywordMode = this.getNodeParameter('keywordMode', itemIndex, 'any') as 'any' | 'all';
				const region = this.getNodeParameter('region', itemIndex, '') as string;
				const lookbackDays = this.getNodeParameter('lookbackDays', itemIndex, 3) as number;
				const onlyOpen = this.getNodeParameter('onlyOpen', itemIndex, true) as boolean;
				const maxResults = this.getNodeParameter('maxResults', itemIndex, 25) as number;
				const additionalOptions = this.getNodeParameter(
					'additionalOptions',
					itemIndex,
					{},
				) as IDataObject;

				const minDaysRaw =
					typeof additionalOptions.minDaysUntilDeadline === 'number' &&
					additionalOptions.minDaysUntilDeadline > 0
						? additionalOptions.minDaysUntilDeadline
						: undefined;

				const actorInput = buildActorInputPayload({
					sources,
					sectorPreset,
					customCpvPrefixes,
					keywords,
					keywordMode,
					region,
					lookbackDays,
					onlyOpen,
					maxResults,
					pubDay:
						typeof additionalOptions.pubDay === 'string'
							? additionalOptions.pubDay
							: undefined,
					minDaysUntilDeadline: minDaysRaw,
					onlyActiveTenders:
						typeof additionalOptions.onlyActiveTenders === 'boolean'
							? additionalOptions.onlyActiveTenders
							: true,
					enrichDeadlinesFromEforms:
						typeof additionalOptions.enrichDeadlinesFromEforms === 'boolean'
							? additionalOptions.enrichDeadlinesFromEforms
							: true,
				});

				const timeoutSecs =
					typeof additionalOptions.timeoutSecs === 'number'
						? additionalOptions.timeoutSecs
						: 120;
				const memoryMbytes =
					typeof additionalOptions.memoryMbytes === 'number'
						? additionalOptions.memoryMbytes
						: 256;
				const customActorId =
					typeof additionalOptions.customActorId === 'string'
						? additionalOptions.customActorId
						: DEFAULT_ACTOR_ID;
				const flattenForTables =
					typeof additionalOptions.flattenForTables === 'boolean'
						? additionalOptions.flattenForTables
						: true;

				const url = buildApifySyncRunUrl({
					actorId: customActorId,
					timeoutSecs,
					memoryMbytes,
				});

				const requestOptions: IHttpRequestOptions = {
					method: 'POST',
					url,
					body: actorInput,
					json: true,
					// Client-Timeout minimal höher als Apify-Sync-Timeout, damit Apify sauber antworten kann
					timeout: (timeoutSecs + 15) * 1000,
				};

				const response = await this.helpers.httpRequestWithAuthentication.call(
					this,
					'deEuPublicTendersApifyApi',
					requestOptions,
				);

				if (!Array.isArray(response)) {
					throw new NodeOperationError(
						this.getNode(),
						'Unexpected response from Apify Actor (expected a JSON array of tender items).',
						{ itemIndex },
					);
				}

				for (const rawItem of response) {
					if (rawItem && typeof rawItem === 'object' && !Array.isArray(rawItem)) {
						returnData.push({
							json: normalizeTenderItem(rawItem as IDataObject, flattenForTables),
							pairedItem: { item: itemIndex },
						});
					}
				}
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: {
							error: error instanceof Error ? error.message : String(error),
						},
						pairedItem: { item: itemIndex },
					});
					continue;
				}

				if (error instanceof NodeOperationError || error instanceof NodeApiError) {
					throw error;
				}

				throw new NodeApiError(this.getNode(), error as JsonObject, {
					itemIndex,
					message:
						error instanceof Error
							? `Apify Public Tenders request failed: ${error.message}`
							: 'Apify Public Tenders request failed',
				});
			}
		}

		return [returnData];
	}
}
