FROM node:22.23.5-alpine AS build

ARG NPM_REGISTRY=https://registry.npmmirror.com

WORKDIR /app/frontend

COPY package*.json ./
RUN npm config set registry $NPM_REGISTRY && npm ci

COPY . .
ENV VITE_API_ORIGIN=/api
RUN npm run build
