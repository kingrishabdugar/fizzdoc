# Fizzdoc as a self-hosted container: a static site, so the image is just nginx serving the build.
# docker run -p 8080:8080 ghcr.io/kingrishabdugar/fizzdoc
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY mcp/package.json mcp/
RUN npm ci
COPY . .
RUN SPEECH_PACKS=all npm run build

FROM nginxinc/nginx-unprivileged:alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
