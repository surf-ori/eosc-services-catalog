# The catalogue API (api/app/main.py): /api/services for the EOSC EU Node, /api/catalogue, /api/scrape, PIDs, /mcp.
# See docs/deploy in surf-ori/spii-overview.
#   docker build -t eosc-catalogue-api .
#   docker run -p 8000:8000 eosc-catalogue-api
# The services are the files of this repository at build time: a new image per merge to main (see the guide).
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY api/requirements.txt api/requirements.txt
RUN pip install --no-cache-dir -r api/requirements.txt
COPY api api
COPY services services
COPY agents agents
COPY .well-known .well-known
COPY catalogue.json license.xml robots.txt ./
RUN useradd --system --uid 10001 catalogue
USER catalogue
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/healthz', timeout=4)"
CMD ["uvicorn", "api.app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-proxy-headers"]
