# SHIELD HER — Java Spring Boot Backend

This directory contains the standalone Java 17 / Spring Boot 3.4 backend implementing the privacy-minimized offline sync API for SHIELD HER.

## Privacy Architecture
- Trusted contact names, phone numbers, and exact GPS coordinates stay exclusively on-device in IndexedDB.
- `spring.jackson.deserialization.fail-on-unknown-properties=true` rejects unexpected fields so sensitive PII cannot be accidentally persisted server-side.
- Every record is scoped strictly to the device's `X-Device-Id` token.

## Running Locally
```bash
cd backend-java
mvn spring-boot:run
```

Then set `JAVA_BACKEND_URL=http://localhost:8080` in your root `.env` so the web server proxies `/api/*` requests directly to Spring Boot.
