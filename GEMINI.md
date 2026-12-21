# Reglas del Proyecto — Hogar Santiago (`d:\Hogar`)

* **Inicio de chat:** Lee siempre `docs/HANDOFF.md` primero para tomar el contexto completo (estado actual, fuentes, fórmulas y trampas técnicas ya resueltas).
* **Al terminar cualquier cambio relevante (listo para saltar a otro chat):**
  1. Si tocaste datos o pipeline (`pipeline/`), ejecuta:
     * `python d:\Hogar\pipeline\src\02_build_datasets.py` (o `01_fetch_raw.py` si agregaste fuentes)
     * `python d:\Hogar\pipeline\src\03_validate.py` → confirmar `VALIDACIÓN EXITOSA`
  2. Si tocaste `web/` o datos procesados, sincroniza y compila producción en `d:\Hogar\web` con `npm run build` (**sin** correr `next build` mientras `next dev` use la misma carpeta `.next`; si ocurre, detén `dev`, borra `d:\Hogar\web\.next` y vuelve a levantarlo).
  3. Actualiza `docs/HANDOFF.md` con estado, commits, fuentes/fórmulas, nuevas trampas técnicas y próximos pasos.
  4. Deja el árbol Git limpio haciendo commit local con:
     `git -c user.name="Hogar Dev" -c user.email="dev@local" commit -m "..."`
* **Entorno:** Windows PowerShell 5.1 (`;` en vez de `&&`/`||`).
