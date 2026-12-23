# Built on your computer by deploy/deploy.sh, then sent to the Raspberry Pi.
# The image holds only the app. The tasks file is copied to the Pi separately and mounted at run time,
# so tasks can change without rebuilding the image.
FROM docker.io/library/python:3.13-alpine
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY server.py quest.py ./
COPY static ./static
USER nobody
EXPOSE 8025
CMD ["python3", "server.py", "--host", "0.0.0.0", "--port", "8025", "--config", "/app/config/tasks.json"]
