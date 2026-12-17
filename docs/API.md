# Node API · РЖЯ

API listens on `127.0.0.1:3001`. Vite proxies `/api`, `/media`, `/ws` so clients use the same origin, including through HTTPS ngrok. ML stays private on port 8000. PostgreSQL stores history, settings, signs and consented training samples.

## Security and privacy

Administrative writes require `Authorization: Bearer <ADMIN_TOKEN>`: sign creation, uploads, training, model activation and sample listing. Set a random token in root `.env`. Video is never recorded by the API during recognition: only landmarks arrive, remain in the socket buffer and are discarded on close. Uploads require explicit `consent=true`; files have random names, a 50 MB limit and MP4/WebM signature checks. Training samples remain `pending_review` and are not automatically trained. `approved=true` is an administrator's explicit linguistic review confirmation for dictionary playback; it does not qualify a sample for ML training. Only approved dictionary videos are publicly served. This is a local single-user application; history/settings are shared by users who can reach the server. Do not expose it to untrusted users as a multi-tenant service.

## REST

| Endpoint | Body / result |
|---|---|
| GET `/api/health` | `{status,database,ml}`; dependency failures are honestly `degraded` |
| GET `/api/models` | ML model registry |
| GET `/api/models/active` | active ML metadata or unavailable |
| POST `/api/models/train` | `{architecture:'gru'|'lstm'|'tcn',epochs:30,batchSize?:32}`; asynchronous ML job |
| GET `/api/training/:id` | ML job status/logs/metrics |
| POST `/api/models/activate` | `{id}` |
| GET `/api/signs` | `{items:Sign[]}` |
| POST `/api/signs` | `{label,description?}`; no unverified video assigned |
| POST `/api/signs/upload` | multipart `file,label,performerId,consent='true',approved='false'`; pending review sample |
| GET `/api/samples` | admin-only sample review list |
| PATCH `/api/samples/:id` | admin `{label?,performerId?,status?:'approved'|'rejected'|'pending_review'}` |
| POST `/api/samples/:id/prepare` | admin; extracts only the approved, consented file recorded in the database through ML |
| POST `/api/translate/text-to-sign` | `{text}` -> `{tokens:[{text,supported,sign}],supportedCount,unsupported,notice}` |
| GET `/api/history` | `{items:History[]}`; latest 100 |
| POST `/api/history` | `{text,direction:'sign-to-text'|'text-to-sign'}`; explicit save |
| DELETE `/api/history/:id` | 204 |
| GET/PUT `/api/settings` | `{showSkeleton,confidenceThreshold,cameraId,playbackSpeed,saveHistory}` |

Unknown words are returned as unsupported. Reverse translation is a limited word lookup in administrator-reviewed videos, not grammatical translation of continuous RSL. No imaginary gestures or substitutions with ASL are generated. Errors have `{error,message,issues?}` and an appropriate HTTP status.

## WebSocket `/ws/recognition`

Send `{type:'landmarks',timestamp?:number,frame:{leftHand:[],rightHand:[],pose:[],face:[]}}`. Each point is `{x,y,z}`. Maximum lengths are 21/21/33/478. Missing detections are empty arrays. Send `{type:'reset'}` to clear transcript and segmentation, or `{type:'pause',paused:true}` to pause. Maximum message is 128 KB. Browser should sample at about 15 FPS.

Events: `connection {sessionId}`, `recognition_status {status}`, `model_status {status}`, `prediction {label,confidence,modelId,latencyMs,status}`, `translation {text,word}`, `error {message}`.

A 32-frame sliding window begins inference at 16 frames, no faster than every 200 ms, one inference in flight. A label needs three consecutive confident predictions and is emitted once until another stable label or a five-frame no-hands boundary. Low confidence never appends a word. Tracking loss/pause/reset invalidate pending predictions. Default threshold is .75; saved confidence settings apply to newly opened sockets. Hand absence is a pragmatic isolated-sign boundary, not linguistic sentence segmentation.

## Database

Set `DATABASE_URL` then run `npm run db:generate -w @rsl/api` and `npm run db:push -w @rsl/api`. Schema: `apps/api/prisma/schema.prisma`. Root scripts can start the bundled local PostgreSQL. The API never silently falls back to an in-memory database.
