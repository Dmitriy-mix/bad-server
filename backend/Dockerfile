FROM node:20-alpine

ARG NPM_REGISTRY=https://registry.npmmirror.com

RUN mkdir /app
WORKDIR /app

COPY package*.json ./
RUN npm config set registry $NPM_REGISTRY && npm ci

COPY . .

CMD ["npm", "run", "dev"]