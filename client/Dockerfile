# ─────────────────────────────────────────────
#  Stage 1 — Dependencies
# ─────────────────────────────────────────────
FROM node:20-alpine AS deps

WORKDIR /app

# Install dependencies first (layer cache friendly)
COPY package.json package-lock.json* ./
RUN npm ci

# ─────────────────────────────────────────────
#  Stage 2 — Development server
# ─────────────────────────────────────────────
FROM node:20-alpine AS development

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

EXPOSE 3000

# Vite dev server — bind to 0.0.0.0 so Docker can expose the port
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "3000"]

# ─────────────────────────────────────────────
#  Stage 3 — Production build  (optional target)
#  Build with: docker build --target production .
# ─────────────────────────────────────────────
FROM node:20-alpine AS build

WORKDIR /app
# Vite inlines env vars at build time, so the API URL must be passed here:
#   docker build --target production --build-arg VITE_API_URL=https://api.example.com/api .
ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM nginx:alpine AS production
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
