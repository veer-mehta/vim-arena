FROM node:24.3.0

WORKDIR /

COPY /package*.json /

# for building
RUN npm i

COPY . .

ENV MONGODB_URI=REMOVED
ENV PORT=3000

EXPOSE 3000

# for starting
CMD [ "npm", "run", "dev" ]