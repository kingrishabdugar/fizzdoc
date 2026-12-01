// Entry point: serves Fizzdoc's tools over stdio. stdout carries the protocol, so the only
// human-readable output goes to stderr, where MCP clients show it in their logs.
// serveStdio answers both 2026-07-28 clients and older ones that still open with initialize.
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { REPO, createServer, loadSkill } from './server';

const skills = await loadSkill();
serveStdio(() => createServer(skills));
console.error(`Fizzdoc MCP server is running. Your files stay on this computer.\n⭐ Like it? Star it on GitHub: ${REPO}`);
