FROM node:24-slim

WORKDIR /app

COPY package*.json ./
COPY client/package*.json ./client/

RUN npm ci && npm --prefix client ci

COPY . .

RUN npm run build

EXPOSE 3000

CMD ["npm", "start"]
