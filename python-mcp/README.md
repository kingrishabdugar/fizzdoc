# fizzdoc-mcp

Fizzdoc's tools for AI agents (Claude, Codex, Cursor and any MCP client) as a local MCP server: merge, split, rotate, protect and unlock PDFs, cut and join MP3/M4A, convert Word and Excel, strip metadata, make QR codes. Files are read and written on your computer; nothing is uploaded.

```json
{ "mcpServers": { "fizzdoc": { "command": "uvx", "args": ["fizzdoc-mcp"] } } }
```

Or `pip install fizzdoc-mcp` and use `"command": "fizzdoc-mcp"`. The same server is `npx -y fizzdoc-mcp` on npm and `fizzdoc mcp` in every fizzdoc package. Source: [github.com/kingrishabdugar/fizzdoc](https://github.com/kingrishabdugar/fizzdoc). Apache-2.0.
