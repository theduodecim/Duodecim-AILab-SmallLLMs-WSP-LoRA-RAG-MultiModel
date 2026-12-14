# Testing Small Models with Weight-Space Programming

Laboratorio de evaluación local para LFM2.5 350M y futuras variantes WSP. No contiene pesos ni motores; reutiliza los archivos locales existentes.

Desde la raíz, con Python 3.9+ y llama.cpp instalado:

```powershell
python .\wsp_lab\lab.py run --limit 5 --label smoke
python .\wsp_lab\lab.py run --label baseline --split dev
```

Consultar [documentación del laboratorio](wsp_lab/README.md). El conjunto de validación es público: no usarlo para diseñar parches; reservar una evaluación nueva e independiente si se necesita una prueba ciega.
