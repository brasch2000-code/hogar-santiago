# Hogar Santiago — Aplicación Web

Aplicación interactiva del comparador territorial del **Gran Santiago** (37 comunas y 2.533 micro-zonas hexagonales):

- **Next.js (App Router, TypeScript, Tailwind CSS)**
- **MapLibre GL JS v6** (Macro Comunas ↔ Micro Hexágonos por zoom, capas de calor, 17 combinaciones de Metro, salud, colegios, jardines/salas cuna, servicios y radios 500 m / 1 km)
- **Mis Propiedades (Pieza B)**, **Comparador lado a lado (hasta 3)** con gráfico radar SVG y **exportación directa a PDF** (`jspdf` + `jspdf-autotable`)

## Ejecución local

```powershell
# Sincroniza automáticamente ../pipeline/data/processed/* y el worker de MapLibre hacia public/
npm run dev -- -p 3000
```

Abrir **`http://localhost:3000`**.

Para generar los datos base o revisar el estado completo del proyecto, ver [HANDOFF.md](../docs/HANDOFF.md) y [ARQUITECTURA.md](../docs/ARQUITECTURA.md).
