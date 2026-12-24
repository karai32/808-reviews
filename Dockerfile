FROM python:3.13-slim

WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY server.py sources.py db.py projects.json ./

ENV HOST=0.0.0.0 PORT=8080 DB=/data/reviews.db PYTHONUNBUFFERED=1
EXPOSE 8080
USER 65534:65534

CMD ["python", "server.py"]
