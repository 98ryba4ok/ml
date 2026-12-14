FROM node:24-alpine
WORKDIR /app
COPY server.mjs .
USER node
EXPOSE 5555
CMD ["node", "server.mjs"]
