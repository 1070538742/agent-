import { StewardServer } from './webui.js';
import { ApprovalStore } from '../core/governance/approval-store.js';
import { loadConfig } from '../core/config/config.js';
import { SecureStore } from '../core/credentials/secure-store.js';
import { resolve } from 'node:path';

const cfg = loadConfig();
const approvals = new ApprovalStore();
const port = Number(process.env.PORT ?? 3000);
const server = await new StewardServer({ approvals, config: cfg }).start(port);
console.log(`Steward console 已启动: ${server.url}`);
