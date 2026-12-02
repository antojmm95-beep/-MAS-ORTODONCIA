<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/75f71817-05c4-4033-bd64-e08e24018b7a

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Desarrollo en Dev Container

Abra el repositorio en VS Code y seleccione **Reopen in Container**. El entorno
inicia PostgreSQL y MinIO con `docker-compose.dev.yml`, instala las dependencias
de Node y deja disponible la aplicación en `http://localhost:3000`.

Ejecute `npm run dev` en la terminal del contenedor para iniciar la aplicación.
Si aún no existe `.env`, el Dev Container lo crea desde `.env.example`.
