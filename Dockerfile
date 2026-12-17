FROM node:22-alpine AS frontend
WORKDIR /web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir 'fastapi>=0.115,<1' 'uvicorn>=0.30,<1' 'psycopg[binary]>=3.2,<4' 'pandas>=2.2,<3'
COPY src/ src/
COPY data/cleaned/ data/cleaned/
COPY --from=frontend /web/dist web/dist
CMD ["uvicorn", "src.api:app", "--host", "0.0.0.0", "--port", "8000"]
