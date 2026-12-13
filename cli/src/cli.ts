// fizzdoc command line. "fizzdoc mcp" runs the MCP server (the same one as the fizzdoc-mcp package),
// so every package that installs fizzdoc also gives AI agents its tools.
if (process.argv[2] === 'mcp') await import('../../mcp/src/cli');
else await import('./commands');

export {};
