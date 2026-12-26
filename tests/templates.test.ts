import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

interface N8nWorkflowTemplate {
	name: string;
	nodes: Array<{
		id: string;
		name: string;
		type: string;
		typeVersion: number;
		position: [number, number];
		parameters: Record<string, unknown>;
	}>;
	connections: Record<
		string,
		{
			main?: Array<Array<{ node: string; type: string; index: number }>>;
		}
	>;
	active: boolean;
	settings: Record<string, unknown>;
}

describe('n8n Package Manifest & Importierbare Workflow-Templates', () => {
	it('erfüllt alle n8n Community Node package.json Anforderungen', () => {
		const pkg = JSON.parse(readFileSync(resolve(rootDir, 'package.json'), 'utf8')) as {
			name: string;
			license: string;
			keywords: string[];
			files: string[];
			n8n: {
				n8nNodesApiVersion: number;
				credentials: string[];
				nodes: string[];
			};
		};

		expect(pkg.name).toBe('n8n-nodes-de-eu-public-tenders');
		expect(pkg.license).toBe('MIT');
		expect(pkg.keywords).toContain('n8n-community-node-package');
		expect(pkg.files).toContain('dist');
		expect(pkg.n8n.n8nNodesApiVersion).toBe(1);
		expect(pkg.n8n.credentials).toEqual([
			'dist/credentials/DeEuPublicTendersApifyApi.credentials.js',
		]);
		expect(pkg.n8n.nodes).toEqual([
			'dist/nodes/DeEuPublicTenders/DeEuPublicTenders.node.js',
		]);
	});

	for (const filename of [
		'01-daily-it-tenders-alert.json',
		'02-tenders-to-google-sheets.json',
	]) {
		it(`Template ${filename} ist valides n8n-Workflow-JSON mit konsistenten Connections`, () => {
			const raw = readFileSync(resolve(rootDir, 'templates', filename), 'utf8');
			const wf = JSON.parse(raw) as N8nWorkflowTemplate;

			expect(wf.name.length).toBeGreaterThan(5);
			expect(wf.active).toBe(false);
			expect(Array.isArray(wf.nodes)).toBe(true);
			expect(wf.nodes.length).toBeGreaterThanOrEqual(3);

			const nodeNames = new Set(wf.nodes.map((n) => n.name));
			const hasOurNode = wf.nodes.some(
				(n) => n.type === 'n8n-nodes-de-eu-public-tenders.deEuPublicTenders',
			);
			expect(hasOurNode).toBe(true);

			// Jede Verbindung muss auf existierende Node-Namen zeigen
			for (const [sourceName, conn] of Object.entries(wf.connections)) {
				expect(nodeNames.has(sourceName)).toBe(true);
				for (const branch of conn.main ?? []) {
					for (const edge of branch) {
						expect(nodeNames.has(edge.node)).toBe(true);
						expect(edge.type).toBe('main');
					}
				}
			}

			// Keine echten API-Tokens in Templates
			const tokenPrefixPattern = new RegExp(['apify', 'api', '[A-Za-z0-9]{8,}'].join('_'));
			expect(raw).not.toMatch(tokenPrefixPattern);
		});
	}
});
