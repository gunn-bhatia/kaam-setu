FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
# Production defaults: listen on all interfaces, start with an EMPTY database.
# Mount a volume on /app/data so the database and uploads survive restarts.
ENV HOST=0.0.0.0 PORT=8000 KS_SEED=0
VOLUME ["/app/data"]
EXPOSE 8000
CMD ["python", "backend/server.py"]
