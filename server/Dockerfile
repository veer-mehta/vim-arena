FROM node:24.3.0

WORKDIR /

COPY /package*.json /

# for building
RUN npm i

COPY . .

# MONGODB_URI and GOOGLE_CLIENT_ID must be set on the host, never in this file
ENV PORT=3000

EXPOSE 3000

# for starting
CMD [ "npm", "run", "dev" ]