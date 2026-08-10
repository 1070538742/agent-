FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --include=dev
COPY . .
RUN npm run build

FROM node:20-alpine
WORKDIR /workspace
RUN addgroup -S steward && adduser -S steward -G steward
COPY --from=build /app/dist /app/dist
COPY --from=build /app/node_modules /app/node_modules
COPY --from=build /app/config /app/config
COPY --from=build /app/package.json /app/package.json
USER steward
EXPOSE 3000
ENV NODE_ENV=production
CMD ["node", "/app/dist/server/entry.js"]
