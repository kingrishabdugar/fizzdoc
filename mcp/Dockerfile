# The Fizzdoc MCP server (stdio) as a container, built from this repo.
# From the repo root: docker build -f mcp/Dockerfile -t fizzdoc-mcp .
# docker run -i --rm --network none -v "$PWD:$PWD" fizzdoc-mcp
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY mcp/package.json mcp/
COPY cli/package.json cli/
RUN npm ci
COPY . .
RUN npm pack -w mcp

FROM node:22-alpine
COPY --from=build /app/fizzdoc-mcp-*.tgz /tmp/fizzdoc-mcp.tgz
RUN npm install -g /tmp/fizzdoc-mcp.tgz && rm /tmp/fizzdoc-mcp.tgz
ENTRYPOINT ["fizzdoc-mcp"]
