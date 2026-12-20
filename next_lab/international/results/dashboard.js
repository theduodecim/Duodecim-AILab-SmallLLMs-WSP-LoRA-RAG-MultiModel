globalThis.duodecimData = {
 "tables": {
  "A": "General · ≤500 M",
  "B": "General · ≤1.000 M",
  "C": "Matemáticas",
  "D": "Código",
  "E": "Instrucciones",
  "F": "Conocimiento",
  "G": "Herramientas",
  "H": "Embeddings",
  "I": "Evolución",
  "J": "Comparación directa",
  "K": "Eficiencia",
  "L": "SMTR y MCP"
 },
 "groups": [
  {
   "key": "E",
   "title": "IFEval · 541 prompts y 834 instrucciones",
   "note": "Evaluador de Google. Los cortes por longitud se puntúan tal como llegaron. El detector de idioma aceptó el caso 3112 por excepción en los tres modelos.",
   "columns": [
    "Prompt estricto",
    "Prompt flexible",
    "Instr. estricta",
    "Instr. flexible"
   ],
   "rows": [
    [
     "Original GGUF",
     354.483968,
     69.50092421441775,
     72.08872458410352,
     78.41726618705036,
     80.57553956834532
    ],
    [
     "WSP V10",
     354.483968,
     68.20702402957487,
     71.71903881700554,
     77.45803357314149,
     80.3357314148681
    ],
    [
     "Next Hybrid",
     354.483968,
     70.0554528650647,
     72.64325323475046,
     78.65707434052757,
     80.57553956834532
    ]
   ],
   "sources": [
    [
     "ifeval",
     "international/results/ifeval.json"
    ]
   ],
   "status": "Verificado local",
   "order": "rank",
   "digits": 2
  },
  {
   "key": "H",
   "title": "SICK-R · 9.927 pares en inglés",
   "note": "Coseno entre vectores de 1.024 dimensiones con pooling medio. Correlación en escala de −1 a 1. Es una tarea individual de MTEB. No mide recuperación ni uso de herramientas.",
   "columns": [
    "Spearman ρ"
   ],
   "rows": [
    [
     "Original GGUF",
     354.483968,
     0.5358173465233598
    ],
    [
     "WSP V10",
     354.483968,
     0.5349589950563169
    ],
    [
     "Next Hybrid",
     354.483968,
     0.5384411532888852
    ]
   ],
   "sources": [
    [
     "sickr",
     "international/results/sickr.json"
    ]
   ],
   "status": "Verificado local",
   "order": "rank",
   "digits": 4
  },
  {
   "key": "C",
   "title": "GSM8K · 1.319 problemas",
   "note": "Cinco ejemplos fijos. La primera cifra exige el formato ####. La segunda extrae el último número. La tercera solo mide presencia del patrón, sin comprobar la respuesta.",
   "columns": [
    "Estricto",
    "Flexible",
    "Marcador válido"
   ],
   "rows": [
    [
     "Original GGUF",
     354.483968,
     0.6065200909780136,
     21.455648218347232,
     4.776345716451858
    ],
    [
     "WSP V10",
     354.483968,
     0.6065200909780136,
     20.470053070507962,
     6.368460955269144
    ],
    [
     "Next Hybrid",
     354.483968,
     1.1372251705837755,
     19.408642911296436,
     19.48445792266869
    ]
   ],
   "sources": [
    [
     "gsm8k",
     "international/results/gsm8k.json"
    ]
   ],
   "status": "Verificado local",
   "order": "rank",
   "digits": 2
  },
  {
   "key": "J",
   "title": "Tres modelos congelados",
   "note": "Los tres GGUF comparten arquitectura y vocabulario. GSM8K estricto exige el formato de respuesta. El diagnóstico flexible busca el último número en las mismas respuestas. La diferencia cambia de signo para Hybrid.",
   "columns": [
    "IFEval estricto %",
    "SICK-R ρ",
    "GSM8K estricto %",
    "GSM8K flexible %"
   ],
   "rows": [
    [
     "Original GGUF",
     354.483968,
     69.50092421441775,
     0.5358173465233598,
     0.6065200909780136,
     21.455648218347232
    ],
    [
     "WSP V10",
     354.483968,
     68.20702402957487,
     0.5349589950563169,
     0.6065200909780136,
     20.470053070507962
    ],
    [
     "Next Hybrid",
     354.483968,
     70.0554528650647,
     0.5384411532888852,
     1.1372251705837755,
     19.408642911296436
    ]
   ],
   "sources": [
    [
     "ifeval",
     "international/results/ifeval.json"
    ],
    [
     "sickr",
     "international/results/sickr.json"
    ],
    [
     "gsm8k",
     "international/results/gsm8k.json"
    ],
    [
     "Intervalos",
     "international/results/intervals.json"
    ]
   ],
   "status": "Verificado local",
   "order": "fixed"
  },
  {
   "key": "A",
   "title": "OlmoBaseEval · modelos base",
   "note": "Media de cinco áreas. Tamaños redondeados de Ai2. La tabla histórica omitía Qwen2.5-0.5B. El 30,5 pertenece a LFM2.5-350M-Base. Los tres GGUF locales son derivados instruct y quedan sin puesto.",
   "columns": [
    "Media",
    "STEM",
    "Otras MC",
    "QA",
    "Matemáticas",
    "Código"
   ],
   "rows": [
    [
     "SmolLM2-135M",
     135,
     18.3,
     24.8,
     28.1,
     35.9,
     1.4,
     1.2
    ],
    [
     "LFM2.5-230M-Base",
     230,
     27.1,
     43.9,
     45.7,
     32.7,
     9.3,
     3.8
    ],
    [
     "Gemma 3 270M",
     268,
     18.2,
     24.5,
     28.5,
     35.5,
     1.3,
     1.5
    ],
    [
     "Olmicro 275M",
     275,
     27.4,
     39.0,
     44.0,
     40.9,
     7.8,
     5.4
    ],
    [
     "Granite 4.0 H 350M",
     340,
     31.5,
     36.4,
     40.2,
     44.7,
     16.3,
     20.1
    ],
    [
     "Granite 4.0 350M",
     352,
     30.6,
     35.5,
     35.9,
     47.7,
     15.4,
     18.7
    ],
    [
     "LFM2.5-350M-Base",
     354,
     30.5,
     46.9,
     48.6,
     37.0,
     14.0,
     5.8
    ],
    [
     "SmolLM2-360M",
     362,
     22.4,
     25.3,
     28.5,
     48.3,
     3.5,
     6.2
    ],
    [
     "Olmicro 450M",
     454,
     34.1,
     45.1,
     51.1,
     47.1,
     17.6,
     9.7
    ],
    [
     "Qwen2.5-0.5B",
     494,
     39.1,
     51.2,
     55.4,
     47.2,
     23.7,
     17.8
    ]
   ],
   "sources": [
    [
     "Ai2 · tablas 12, 16 y 17",
     "https://allenai.org/papers/olmicro#page=42"
    ],
    [
     "Protocolo",
     "https://github.com/allenai/olmicro/blob/main/docs/evaluation.md"
    ]
   ],
   "status": "Publicado",
   "order": "rank"
  },
  {
   "key": "A",
   "title": "Sphota · modelos posentrenados",
   "note": "BF16 en vLLM. La primera media da cuatro votos a IFEval. La segunda promedia seis áreas. Los GGUF locales no completaron las 16 métricas y quedan sin puesto.",
   "columns": [
    "16 métricas",
    "6 áreas"
   ],
   "rows": [
    [
     "Sphota-240M",
     240,
     54.82,
     49.08
    ],
    [
     "LFM2.5-350M",
     354.484,
     47.65,
     39.4
    ],
    [
     "MiniCPM4-0.5B",
     433.874,
     44.58,
     40.52
    ],
    [
     "Gemma 3 270M IT",
     268.098,
     32.46,
     26.64
    ],
    [
     "MobileLLM-R1-360M",
     359,
     27.05,
     21.8
    ]
   ],
   "sources": [
    [
     "Sphota · tabla 7.1",
     "https://arxiv.org/html/2612.19228v2#S7.T1"
    ]
   ],
   "status": "Publicado",
   "order": "rank"
  },
  {
   "key": "B",
   "title": "OlmoBaseEval · modelos base",
   "note": "Media de cinco áreas. Tamaños redondeados de Ai2. La tabla histórica omitía Qwen2.5-0.5B. El 30,5 pertenece a LFM2.5-350M-Base. Los tres GGUF locales son derivados instruct y quedan sin puesto.",
   "columns": [
    "Media",
    "STEM",
    "Otras MC",
    "QA",
    "Matemáticas",
    "Código"
   ],
   "rows": [
    [
     "SmolLM2-135M",
     135,
     18.3,
     24.8,
     28.1,
     35.9,
     1.4,
     1.2
    ],
    [
     "LFM2.5-230M-Base",
     230,
     27.1,
     43.9,
     45.7,
     32.7,
     9.3,
     3.8
    ],
    [
     "Gemma 3 270M",
     268,
     18.2,
     24.5,
     28.5,
     35.5,
     1.3,
     1.5
    ],
    [
     "Olmicro 275M",
     275,
     27.4,
     39.0,
     44.0,
     40.9,
     7.8,
     5.4
    ],
    [
     "Granite 4.0 H 350M",
     340,
     31.5,
     36.4,
     40.2,
     44.7,
     16.3,
     20.1
    ],
    [
     "Granite 4.0 350M",
     352,
     30.6,
     35.5,
     35.9,
     47.7,
     15.4,
     18.7
    ],
    [
     "LFM2.5-350M-Base",
     354,
     30.5,
     46.9,
     48.6,
     37.0,
     14.0,
     5.8
    ],
    [
     "SmolLM2-360M",
     362,
     22.4,
     25.3,
     28.5,
     48.3,
     3.5,
     6.2
    ],
    [
     "Olmicro 450M",
     454,
     34.1,
     45.1,
     51.1,
     47.1,
     17.6,
     9.7
    ],
    [
     "Qwen2.5-0.5B",
     494,
     39.1,
     51.2,
     55.4,
     47.2,
     23.7,
     17.8
    ],
    [
     "Falcon-H1 0.5B",
     521,
     48.5,
     59.5,
     62.6,
     50.8,
     46.9,
     22.8
    ],
    [
     "Qwen3-0.6B-Base",
     596,
     47.1,
     57.5,
     62.4,
     52.1,
     40.6,
     23.0
    ],
    [
     "Qwen3.5-0.8B-Base",
     773,
     43.9,
     58.1,
     64.4,
     52.4,
     30.6,
     14.2
    ],
    [
     "Olmicro 810M",
     810,
     41.5,
     53.0,
     61.0,
     54.9,
     24.4,
     14.3
    ],
    [
     "Gemma 3 1B",
     1000,
     22.3,
     25.8,
     27.5,
     51.9,
     1.9,
     4.2
    ]
   ],
   "sources": [
    [
     "Ai2 · tablas 12, 16 y 17",
     "https://allenai.org/papers/olmicro#page=42"
    ],
    [
     "Protocolo",
     "https://github.com/allenai/olmicro/blob/main/docs/evaluation.md"
    ]
   ],
   "status": "Publicado",
   "order": "rank"
  },
  {
   "key": "B",
   "title": "Sphota · modelos posentrenados",
   "note": "BF16 en vLLM. La primera media da cuatro votos a IFEval. La segunda promedia seis áreas. Los GGUF locales no completaron las 16 métricas y quedan sin puesto.",
   "columns": [
    "16 métricas",
    "6 áreas"
   ],
   "rows": [
    [
     "Sphota-240M",
     240,
     54.82,
     49.08
    ],
    [
     "LFM2-700M",
     742.489,
     50.81,
     46.53
    ],
    [
     "LFM2.5-350M",
     354.484,
     47.65,
     39.4
    ],
    [
     "MiniCPM4-0.5B",
     433.874,
     44.58,
     40.52
    ],
    [
     "Qwen3-0.6B",
     596.05,
     46.63,
     40.13
    ],
    [
     "Gemma 3 270M IT",
     268.098,
     32.46,
     26.64
    ],
    [
     "MobileLLM-R1-360M",
     359,
     27.05,
     21.8
    ]
   ],
   "sources": [
    [
     "Sphota · tabla 7.1",
     "https://arxiv.org/html/2612.19228v2#S7.T1"
    ]
   ],
   "status": "Publicado",
   "order": "rank"
  },
  {
   "key": "C",
   "title": "Meta · razonamiento e instruct",
   "note": "Sin ejemplos, pass@1. Incluye modelos de razonamiento. No se igualó el presupuesto de generación con el experimento local.",
   "columns": [
    "GSM8K",
    "MATH500"
   ],
   "rows": [
    [
     "SmolLM2-135M-Instruct",
     135,
     2.4,
     3
    ],
    [
     "MobileLLM-R1-140M",
     140,
     4.1,
     6.2
    ],
    [
     "MobileLLM-R1.5-140M",
     140,
     8.3,
     16
    ],
    [
     "Gemma 3 270M IT",
     268.098,
     8.4,
     6.8
    ],
    [
     "SmolLM2-360M-Instruct",
     362,
     8.1,
     3.4
    ],
    [
     "MobileLLM-R1-360M",
     359,
     24.5,
     28.4
    ],
    [
     "MobileLLM-R1.5-360M",
     359,
     52.8,
     63.4
    ],
    [
     "Qwen2.5-0.5B-Instruct",
     494.033,
     48.1,
     31.2
    ],
    [
     "Qwen3-0.6B",
     596.05,
     79.2,
     73
    ],
    [
     "MobileLLM-R1-950M",
     949,
     67.5,
     74
    ],
    [
     "MobileLLM-R1.5-950M",
     949,
     82.6,
     86.6
    ],
    [
     "Gemma 3 1B IT",
     999.886,
     62.9,
     45.4
    ]
   ],
   "sources": [
    [
     "Meta · evaluación R1.5",
     "https://huggingface.co/facebook/MobileLLM-R1.5-950M#evaluation"
    ]
   ],
   "status": "Publicado",
   "order": "rank"
  },
  {
   "key": "C",
   "title": "Sphota · GSM8K estricto",
   "note": "Cinco ejemplos, greedy, chat y BF16. Cambian el motor, la cuantización y posiblemente los ejemplos frente al ensayo local.",
   "columns": [
    "GSM8K"
   ],
   "rows": [
    [
     "Sphota-240M",
     240,
     43.4
    ],
    [
     "LFM2-700M",
     742.489,
     47
    ],
    [
     "LFM2.5-350M",
     354.484,
     8.3
    ],
    [
     "MiniCPM4-0.5B",
     433.874,
     33.7
    ],
    [
     "Qwen3-0.6B",
     596.05,
     7.8
    ],
    [
     "Gemma 3 270M IT",
     268.098,
     0.1
    ],
    [
     "MobileLLM-R1-360M",
     359,
     0
    ]
   ],
   "sources": [
    [
     "Sphota · tabla 7.1",
     "https://arxiv.org/html/2612.19228v2#S7.T1"
    ]
   ],
   "status": "Publicado",
   "order": "rank"
  },
  {
   "key": "D",
   "title": "Meta · LiveCodeBench v6",
   "note": "Sin ejemplos. Pass@1 medio de 16 corridas. No se ejecutó código local.",
   "columns": [
    "LiveCodeBench"
   ],
   "rows": [
    [
     "SmolLM2-135M-Instruct",
     135,
     0
    ],
    [
     "MobileLLM-R1-140M",
     140,
     1.7
    ],
    [
     "MobileLLM-R1.5-140M",
     140,
     1.5
    ],
    [
     "Gemma 3 270M IT",
     268.098,
     0
    ],
    [
     "SmolLM2-360M-Instruct",
     362,
     0.7
    ],
    [
     "MobileLLM-R1-360M",
     359,
     5.1
    ],
    [
     "MobileLLM-R1.5-360M",
     359,
     8.6
    ],
    [
     "Qwen2.5-0.5B-Instruct",
     494.033,
     3.6
    ],
    [
     "Qwen3-0.6B",
     596.05,
     14.9
    ],
    [
     "MobileLLM-R1-950M",
     949,
     19.9
    ],
    [
     "MobileLLM-R1.5-950M",
     949,
     29.1
    ],
    [
     "Gemma 3 1B IT",
     999.886,
     2
    ]
   ],
   "sources": [
    [
     "Meta · evaluación R1.5",
     "https://huggingface.co/facebook/MobileLLM-R1.5-950M#evaluation"
    ]
   ],
   "status": "Publicado",
   "order": "rank"
  },
  {
   "key": "D",
   "title": "Sphota · programación",
   "note": "Evaluación de generación de código con tareas de lm-eval.",
   "columns": [
    "MBPP",
    "HumanEval"
   ],
   "rows": [
    [
     "Sphota-240M",
     240,
     18,
     17.1
    ],
    [
     "LFM2-700M",
     742.489,
     15.2,
     21.3
    ],
    [
     "LFM2.5-350M",
     354.484,
     17,
     15.9
    ],
    [
     "MiniCPM4-0.5B",
     433.874,
     1.6,
     7.3
    ],
    [
     "Qwen3-0.6B",
     596.05,
     32.8,
     40.9
    ],
    [
     "Gemma 3 270M IT",
     268.098,
     10.4,
     14.6
    ],
    [
     "MobileLLM-R1-360M",
     359,
     0,
     7.3
    ]
   ],
   "sources": [
    [
     "Sphota · tabla 7.1",
     "https://arxiv.org/html/2612.19228v2#S7.T1"
    ]
   ],
   "status": "Publicado",
   "order": "rank"
  },
  {
   "key": "E",
   "title": "Sphota · IFEval",
   "note": "Por prompt e instrucción, estricto y flexible. Sin ejemplos, greedy, hasta 1.024 tokens, BF16. Contraste externo independiente de la ficha de Liquid.",
   "columns": [
    "Prompt estricto",
    "Prompt flexible",
    "Instr. estricta",
    "Instr. flexible"
   ],
   "rows": [
    [
     "Sphota-240M",
     240,
     79.1,
     81.7,
     85.6,
     87.4
    ],
    [
     "LFM2-700M",
     742.489,
     65.6,
     68.6,
     75.3,
     77.6
    ],
    [
     "LFM2.5-350M",
     354.484,
     71.7,
     75.2,
     80.2,
     83
    ],
    [
     "MiniCPM4-0.5B",
     433.874,
     49.5,
     55.3,
     61.5,
     67
    ],
    [
     "Qwen3-0.6B",
     596.05,
     58.2,
     62.3,
     67.9,
     71.5
    ],
    [
     "Gemma 3 270M IT",
     268.098,
     25.7,
     27.4,
     38.4,
     39.9
    ],
    [
     "MobileLLM-R1-360M",
     359,
     17.7,
     18.9,
     30.2,
     31.9
    ]
   ],
   "sources": [
    [
     "Sphota · tabla 7.1",
     "https://arxiv.org/html/2612.19228v2#S7.T1"
    ]
   ],
   "status": "Publicado",
   "order": "rank"
  },
  {
   "key": "E",
   "title": "Liquid AI · fichas de modelos",
   "note": "Liquid no identifica todas las condiciones ni la agregación del 76,96. No se puede restar del porcentaje local de prompts estrictos.",
   "columns": [
    "IFEval",
    "IFBench",
    "Multi-IF"
   ],
   "rows": [
    [
     "LFM2.5-230M",
     229.693,
     71.71,
     38.4,
     37.7
    ],
    [
     "LFM2.5-350M",
     354.484,
     76.96,
     40.69,
     44.92
    ],
    [
     "LFM2-350M",
     354.484,
     64.96,
     18.2,
     32.92
    ],
    [
     "Granite 4.0 H 350M",
     340.332,
     61.27,
     17.22,
     28.7
    ],
    [
     "Granite 4.0 350M",
     352.38,
     53.48,
     15.98,
     24.21
    ],
    [
     "Qwen3.5-0.8B Instruct",
     873.439,
     59.94,
     22.87,
     41.68
    ],
    [
     "Qwen3.5-0.8B Thinking",
     873.439,
     32.93,
     22,
     26.44
    ],
    [
     "Gemma 3 1B IT",
     999.886,
     63.49,
     20.33,
     44.25
    ]
   ],
   "sources": [
    [
     "Liquid AI · 350M",
     "https://huggingface.co/LiquidAI/LFM2.5-350M#benchmarks"
    ],
    [
     "Liquid AI · 230M",
     "https://huggingface.co/LiquidAI/LFM2.5-230M#benchmarks"
    ]
   ],
   "status": "Publicado",
   "order": "rank"
  },
  {
   "key": "F",
   "title": "Liquid AI · fichas de modelos",
   "note": "MMLU-Pro y GPQA Diamond son pruebas distintas. Liquid no publica MMLU-Pro para Qwen3.5 Thinking en esta tabla.",
   "columns": [
    "GPQA Diamond",
    "MMLU-Pro"
   ],
   "rows": [
    [
     "LFM2.5-230M",
     229.693,
     25.41,
     20.25
    ],
    [
     "LFM2.5-350M",
     354.484,
     30.64,
     20.01
    ],
    [
     "LFM2-350M",
     354.484,
     27.58,
     19.29
    ],
    [
     "Granite 4.0 H 350M",
     340.332,
     22.32,
     13.14
    ],
    [
     "Granite 4.0 350M",
     352.38,
     25.91,
     12.84
    ],
    [
     "Qwen3.5-0.8B Instruct",
     873.439,
     27.41,
     37.42
    ],
    [
     "Qwen3.5-0.8B Thinking",
     873.439,
     19.29,
     null
    ],
    [
     "Gemma 3 1B IT",
     999.886,
     23.89,
     14.04
    ]
   ],
   "sources": [
    [
     "Liquid AI · 350M",
     "https://huggingface.co/LiquidAI/LFM2.5-350M#benchmarks"
    ],
    [
     "Liquid AI · 230M",
     "https://huggingface.co/LiquidAI/LFM2.5-230M#benchmarks"
    ]
   ],
   "status": "Publicado",
   "order": "rank"
  },
  {
   "key": "G",
   "title": "Liquid AI · fichas de modelos",
   "note": "Las dos versiones de BFCL tienen coberturas diferentes. CaseReportBench mide extracción estructurada. Ninguna columna mide SMTR.",
   "columns": [
    "BFCL v3",
    "BFCL v4",
    "CaseReportBench"
   ],
   "rows": [
    [
     "LFM2.5-230M",
     229.693,
     43.26,
     21.03,
     22.51
    ],
    [
     "LFM2.5-350M",
     354.484,
     44.11,
     21.86,
     32.45
    ],
    [
     "LFM2-350M",
     354.484,
     22.95,
     12.29,
     11.67
    ],
    [
     "Granite 4.0 H 350M",
     340.332,
     43.07,
     13.28,
     12.44
    ],
    [
     "Granite 4.0 350M",
     352.38,
     39.58,
     13.73,
     0.84
    ],
    [
     "Qwen3.5-0.8B Instruct",
     873.439,
     35.08,
     18.7,
     13.83
    ],
    [
     "Qwen3.5-0.8B Thinking",
     873.439,
     39.64,
     25.39,
     0.39
    ],
    [
     "Gemma 3 1B IT",
     999.886,
     16.61,
     7.17,
     2.28
    ]
   ],
   "sources": [
    [
     "Liquid AI · 350M",
     "https://huggingface.co/LiquidAI/LFM2.5-350M#benchmarks"
    ],
    [
     "Liquid AI · 230M",
     "https://huggingface.co/LiquidAI/LFM2.5-230M#benchmarks"
    ]
   ],
   "status": "Publicado",
   "order": "rank"
  },
  {
   "key": "G",
   "title": "Google · especialista en herramientas",
   "note": "Categorías de una sola interacción, sin ejemplos. No equivalen al total de BFCL v3 o v4.",
   "columns": [
    "Simple",
    "Multiple",
    "Parallel",
    "Irrelevancia"
   ],
   "rows": [
    [
     "FunctionGemma 270M IT",
     268.098,
     61.6,
     63.5,
     39,
     73.7
    ]
   ],
   "sources": [
    [
     "Google · FunctionGemma",
     "https://huggingface.co/google/functiongemma-270m-it#evaluation"
    ]
   ],
   "status": "Publicado",
   "order": "rank"
  },
  {
   "key": "H",
   "title": "Snowflake · embeddings especializados",
   "note": "SICK-R test, misma revisión y coseno. Resultados declarados en las fichas, divididos por 100. Los codificadores y la implementación difieren. No se mezclan en un ranking con los GGUF.",
   "columns": [
    "Spearman ρ"
   ],
   "rows": [
    [
     "Arctic Embed S",
     33.212,
     0.6966114097154585
    ],
    [
     "Arctic Embed M",
     108.892,
     0.6912484963763647
    ]
   ],
   "sources": [
    [
     "Snowflake · S",
     "https://huggingface.co/Snowflake/snowflake-arctic-embed-s/blob/e596f507467533e48a2e17c007f0e1dacc837b33/README.md"
    ],
    [
     "Snowflake · M",
     "https://huggingface.co/Snowflake/snowflake-arctic-embed-m/blob/fc74610d18462d218e312aa986ec5c8a75a98152/README.md"
    ]
   ],
   "status": "Publicado",
   "order": "rank",
   "digits": 4
  },
  {
   "key": "I",
   "title": "19 dic · NG1 por HTTP",
   "note": "Desarrollo histórico, retención S3, evaluación final independiente y casos profesionales. El control nativo es una reconversión sin entrenamiento. Las diez variantes terminaron con 0/12 en el banco profesional.",
   "columns": [
    "Hist. /100",
    "S3 /36",
    "Cobertura %",
    "Final /32",
    "Prof. /12"
   ],
   "rows": [
    [
     "Original GGUF",
     354.483968,
     34,
     6,
     31.4815,
     2,
     0
    ],
    [
     "WSP V10",
     354.483968,
     42,
     11,
     46.2963,
     1,
     0
    ],
    [
     "Nativo reconvertido",
     354.483968,
     36,
     6,
     34.259299999999996,
     3,
     0
    ],
    [
     "LoRA V1",
     354.483968,
     33,
     16,
     50.890299999999996,
     2,
     0
    ],
    [
     "WSP reconvertido",
     354.483968,
     43,
     10,
     41.6667,
     1,
     0
    ],
    [
     "Mixed",
     354.483968,
     34,
     8,
     33.3333,
     3,
     0
    ],
    [
     "Curriculum",
     354.483968,
     36,
     8,
     30.5556,
     3,
     0
    ],
    [
     "Next Hybrid",
     354.483968,
     41,
     11,
     36.1111,
     4,
     0
    ],
    [
     "Half",
     354.483968,
     34,
     7,
     33.3333,
     3,
     0
    ],
    [
     "Blend",
     354.483968,
     39,
     10,
     36.1111,
     4,
     0
    ]
   ],
   "sources": [
    [
     "NG1",
     "evolution.csv"
    ]
   ],
   "status": "Interno",
   "order": "fixed"
  },
  {
   "key": "I",
   "title": "14 dic · WSP V1–V12 por CLI",
   "note": "Controles emparejados por CLI. En este protocolo V10 pasa de 35 a 43. V11 retrocede en lógica y matemática. Las barras conservan el orden de intervención.",
   "columns": [
    "Hist. /100",
    "Mat. /30",
    "Lógica /30",
    "Instr. /20",
    "Esp. /20"
   ],
   "rows": [
    [
     "Original",
     354.483968,
     35,
     1,
     21,
     5,
     8
    ],
    [
     "WSP V1",
     354.483968,
     40,
     1,
     21,
     10,
     8
    ],
    [
     "WSP V2",
     354.483968,
     36,
     1,
     21,
     5,
     9
    ],
    [
     "WSP V3",
     354.483968,
     41,
     1,
     21,
     10,
     9
    ],
    [
     "WSP V4",
     354.483968,
     36,
     1,
     21,
     5,
     9
    ],
    [
     "WSP V5",
     354.483968,
     41,
     1,
     21,
     10,
     9
    ],
    [
     "WSP V6",
     354.483968,
     40,
     0,
     21,
     10,
     9
    ],
    [
     "WSP V7",
     354.483968,
     41,
     1,
     21,
     10,
     9
    ],
    [
     "WSP V8",
     354.483968,
     41,
     1,
     21,
     10,
     9
    ],
    [
     "WSP V9",
     354.483968,
     41,
     1,
     21,
     10,
     9
    ],
    [
     "WSP V10",
     354.483968,
     43,
     1,
     21,
     10,
     11
    ],
    [
     "WSP V11",
     354.483968,
     39,
     0,
     20,
     9,
     10
    ],
    [
     "WSP V12",
     354.483968,
     43,
     1,
     21,
     10,
     11
    ]
   ],
   "sources": [
    [
     "WSP",
     "../wsp_lab/evolution.csv"
    ]
   ],
   "status": "Interno",
   "order": "fixed"
  },
  {
   "key": "I",
   "title": "14 dic · WSP V13–V21 por HTTP",
   "note": "V10 continúa como referencia general. Ninguna de estas variantes superó los criterios de retención.",
   "columns": [
    "Hist. /100",
    "S3 /36",
    "Cobertura %",
    "Conflictos"
   ],
   "rows": [
    [
     "Original",
     354.483968,
     34.0,
     6.0,
     31.48,
     13.0
    ],
    [
     "WSP V10",
     354.483968,
     42.0,
     11.0,
     46.3,
     9.0
    ],
    [
     "WSP V13",
     354.483968,
     42.0,
     10.0,
     42.59,
     9.0
    ],
    [
     "WSP V14",
     354.483968,
     43.0,
     11.0,
     42.59,
     11.0
    ],
    [
     "WSP V15",
     354.483968,
     42.0,
     10.0,
     43.52,
     10.0
    ],
    [
     "WSP V16",
     354.483968,
     41.0,
     10.0,
     46.3,
     9.0
    ],
    [
     "WSP V17",
     354.483968,
     42.0,
     10.0,
     43.52,
     11.0
    ],
    [
     "WSP V18",
     354.483968,
     42.0,
     11.0,
     46.3,
     9.0
    ],
    [
     "WSP V19",
     354.483968,
     43.0,
     10.0,
     43.52,
     10.0
    ],
    [
     "WSP V20",
     354.483968,
     41.0,
     10.0,
     42.59,
     10.0
    ],
    [
     "WSP V21",
     354.483968,
     41.0,
     10.0,
     42.59,
     10.0
    ]
   ],
   "sources": [
    [
     "S3",
     "../wsp_lab/s3/ranking.csv"
    ]
   ],
   "status": "Interno",
   "order": "fixed"
  },
  {
   "key": "K",
   "title": "Motor · GTX 1660 Ti, 6 GB",
   "note": "PP512 y TG256 sintéticos, cinco repeticiones. La lectura de VRAM es global con el servidor cargado. MB decimales de archivo completo.",
   "columns": [
    "TG256 tok/s",
    "DE",
    "PP512 tok/s",
    "MB",
    "VRAM MiB"
   ],
   "rows": [
    [
     "Original GGUF",
     354.483968,
     476.8462,
     2.712071754213002,
     3599.752,
     229.312224,
     1460
    ],
    [
     "WSP V10",
     354.483968,
     480.4724,
     3.9479650834322353,
     3576.32,
     229.312224,
     1460
    ],
    [
     "Nativo reconvertido",
     354.483968,
     444.4652,
     7.275499652944807,
     3602.402,
     229.314688,
     1456
    ],
    [
     "LoRA V1",
     354.483968,
     477.8026,
     2.5181795607144513,
     3606.258,
     229.314592,
     1442
    ],
    [
     "WSP reconvertido",
     354.483968,
     440.9886,
     9.542630889854248,
     3479.12,
     229.314688,
     974
    ],
    [
     "Mixed",
     354.483968,
     463.5502,
     11.757445755775363,
     3634.958,
     229.314592,
     1203
    ],
    [
     "Curriculum",
     354.483968,
     468.37780000000004,
     2.6203039327528472,
     3549.41,
     229.314592,
     1089
    ],
    [
     "Next Hybrid",
     354.483968,
     412.1474,
     20.40964347557301,
     3469.686,
     229.314592,
     1086
    ],
    [
     "Half",
     354.483968,
     370.73359999999997,
     10.952513583648267,
     3085.888,
     229.314592,
     1147
    ],
    [
     "Blend",
     354.483968,
     437.4438,
     18.600978178579755,
     3567.198,
     229.314592,
     1206
    ]
   ],
   "sources": [
    [
     "NG1",
     "evolution.json"
    ]
   ],
   "status": "Interno",
   "order": "fixed"
  },
  {
   "key": "K",
   "title": "Cliente · streaming largo",
   "note": "Medianas de tres consultas libres. La respuesta de Hybrid tiene solo 11 tokens de salida en la mediana. No demuestra velocidad sostenida en textos largos y correctos.",
   "columns": [
    "Generación tok/s",
    "TTFT ms",
    "Entrada",
    "Salida"
   ],
   "rows": [
    [
     "Original GGUF",
     354.483968,
     363.3159470644489,
     1193.1528999994043,
     3709,
     88
    ],
    [
     "WSP V10",
     354.483968,
     363.77734911616466,
     1200.627700000041,
     3709,
     77
    ],
    [
     "Nativo reconvertido",
     354.483968,
     357.6301045074639,
     1202.5097999994614,
     3709,
     88
    ],
    [
     "LoRA V1",
     354.483968,
     347.5359699728922,
     1210.6013000011444,
     3709,
     31
    ],
    [
     "WSP reconvertido",
     354.483968,
     336.86416888123665,
     1211.1543999999412,
     3709,
     55
    ],
    [
     "Mixed",
     354.483968,
     343.5599683924829,
     1204.3974000007438,
     3709,
     55
    ],
    [
     "Curriculum",
     354.483968,
     350.2467942689247,
     1219.0966000016488,
     3709,
     55
    ],
    [
     "Next Hybrid",
     354.483968,
     292.90296124893825,
     1257.996299998922,
     3709,
     11
    ],
    [
     "Half",
     354.483968,
     304.9761949136748,
     1313.0735999984608,
     3709,
     55
    ],
    [
     "Blend",
     354.483968,
     309.896380623996,
     1383.9614000025904,
     3709,
     55
    ]
   ],
   "sources": [
    [
     "NG1",
     "evolution.json"
    ]
   ],
   "status": "Interno",
   "order": "fixed"
  },
  {
   "key": "L",
   "title": "SMTR · selección entre 13 herramientas",
   "note": "26 consultas válidas por partición. H supera a I por 3 aciertos en validación (+11,54 pp) y pierde 1 en desarrollo. La comparación F/G anterior fue 19 frente a 15. No se midió E en validación.",
   "columns": [
    "Dev Top 1 %",
    "Dev Top 3 %",
    "Val Top 1 %",
    "Val Top 3 %"
   ],
   "rows": [
    [
     "A · Nombre",
     354.483968,
     46.15384615384615,
     80.76923076923077,
     19.230769230769234,
     50.0
    ],
    [
     "B · Descripción",
     354.483968,
     26.923076923076923,
     69.23076923076923,
     26.923076923076923,
     50.0
    ],
    [
     "C · Bilingüe",
     354.483968,
     76.92307692307693,
     84.61538461538461,
     53.84615384615385,
     73.07692307692307
    ],
    [
     "D · Multivector",
     354.483968,
     65.38461538461539,
     92.3076923076923,
     57.692307692307686,
     69.23076923076923
    ],
    [
     "E · Fusión 70/30",
     354.483968,
     76.92307692307693,
     88.46153846153845,
     null,
     null
    ],
    [
     "F · Híbrido inicial",
     354.483968,
     84.61538461538461,
     100,
     73.07692307692307,
     80.76923076923077
    ],
    [
     "G · Léxico inicial",
     354.483968,
     88.46153846153845,
     96.15384615384616,
     57.692307692307686,
     69.23076923076923
    ],
    [
     "H · Híbrido corregido",
     354.483968,
     84.61538461538461,
     100,
     73.07692307692307,
     80.76923076923077
    ],
    [
     "I · Léxico corregido",
     354.483968,
     88.46153846153845,
     96.15384615384616,
     61.53846153846154,
     73.07692307692307
    ]
   ],
   "sources": [
    [
     "Desarrollo",
     "../mcp_lab/results/benchmark-queries-2026-12-19T17-40-37-283Z.json"
    ],
    [
     "Validación",
     "../mcp_lab/results/benchmark-validation-2026-12-19T17-40-42-713Z.json"
    ],
    [
     "Fusión",
     "../mcp_lab/results/ensemble-benchmark-2026-12-19T16-49-12-928Z.json"
    ]
   ],
   "status": "Sistema",
   "order": "fixed"
  },
  {
   "key": "L",
   "title": "Confianza y rechazo",
   "note": "Precisión entre aceptadas y cobertura sobre todas. Negativas en desarrollo y validación, 4 y 14 respectivamente. La confianza es una puntuación de ranking. Los umbrales de H se evaluaron aparte del cliente universal.",
   "columns": [
    "Precisión %",
    "Cobertura %",
    "Umbral",
    "Margen",
    "Aciertos",
    "Errores válidos",
    "Válidas rechaz.",
    "Falsas acept.",
    "Neg. rechaz."
   ],
   "rows": [
    [
     "F · desarrollo",
     354.483968,
     100,
     63.33333333333333,
     0.65,
     0.02,
     19,
     0,
     7,
     0,
     4
    ],
    [
     "F · validación",
     354.483968,
     83.33333333333334,
     30.0,
     0.65,
     0.02,
     10,
     0,
     16,
     2,
     12
    ],
    [
     "H · desarrollo",
     354.483968,
     100,
     70.0,
     0.6,
     0.02,
     21,
     0,
     5,
     0,
     4
    ],
    [
     "H · validación",
     354.483968,
     70.58823529411765,
     42.5,
     0.6,
     0.02,
     12,
     1,
     13,
     4,
     10
    ]
   ],
   "sources": [
    [
     "F",
     "../mcp_lab/results/rejection-results.json"
    ],
    [
     "H",
     "../mcp_lab/results/rejection-fixed-results.json"
    ]
   ],
   "status": "Sistema",
   "order": "fixed"
  },
  {
   "key": "L",
   "title": "Universal MCP v0.3 · MVP experimental",
   "note": "Se verificaron ping, descubrimiento de directorios permitidos y lectura de un texto del sandbox. Argumentos por reglas y AJV. Sin validación autónoma ni calibración entre dominios. La versión musical v0.2 conserva la confirmación de escritura.",
   "columns": [
    "TuxGuitar",
    "Filesystem",
    "Descubiertas",
    "Autorizadas de lectura"
   ],
   "rows": [
    [
     "2 servidores",
     354.483968,
     13,
     14,
     27,
     6
    ]
   ],
   "sources": [
    [
     "Bitácora SMTR",
     "../docs/progress/2026-12-19-smtr-lab.md"
    ],
    [
     "Cliente",
     "../mcp_lab/universal.mjs"
    ],
    [
     "Atlas",
     "../docs/architecture/index.html"
    ]
   ],
   "status": "Sistema",
   "order": "fixed"
  },
  {
   "key": "K",
   "title": "SMTR · concurrencia del enrutador F",
   "note": "Incluye embedding y ranking, sin invocar herramientas. Una pasada por configuración. Lote 512 reconstruido de la bitácora para las primeras cuatro series. Las columnas de concurrencia y p95 corresponden al máximo de cada serie.",
   "columns": [
    "Pico solic./s",
    "Slots",
    "Lote",
    "Concurrentes",
    "p95 ms",
    "Solicitudes",
    "Errores"
   ],
   "rows": [
    [
     "Serie 1",
     354.483968,
     122.44813994744855,
     1,
     512,
     4,
     38.64270000000033,
     750,
     0
    ],
    [
     "Serie 2",
     354.483968,
     122.43190908565558,
     2,
     512,
     16,
     164.6828999999998,
     750,
     0
    ],
    [
     "Serie 3",
     354.483968,
     133.57965421570708,
     4,
     512,
     8,
     77.15790000000015,
     750,
     0
    ],
    [
     "Serie 4",
     354.483968,
     137.47042323844016,
     8,
     512,
     16,
     147.71979999999985,
     750,
     0
    ],
    [
     "Serie 5",
     354.483968,
     125.11442757021533,
     4,
     1024,
     8,
     91.3102000000008,
     750,
     0
    ],
    [
     "Serie 6",
     354.483968,
     124.97867030693413,
     4,
     2048,
     16,
     158.82620000000043,
     750,
     0
    ]
   ],
   "sources": [
    [
     "Bitácora SMTR",
     "../docs/progress/2026-12-19-smtr-lab.md"
    ],
    [
     "1",
     "../mcp_lab/results/concurrency-2026-12-19T17-43-15-152Z.json"
    ],
    [
     "2",
     "../mcp_lab/results/concurrency-2026-12-19T17-46-08-046Z.json"
    ],
    [
     "3",
     "../mcp_lab/results/concurrency-2026-12-19T17-47-05-845Z.json"
    ],
    [
     "4",
     "../mcp_lab/results/concurrency-2026-12-19T17-48-15-162Z.json"
    ],
    [
     "5",
     "../mcp_lab/results/concurrency-2026-12-19T17-50-36-068Z.json"
    ],
    [
     "6",
     "../mcp_lab/results/concurrency-2026-12-19T17-51-22-984Z.json"
    ]
   ],
   "status": "Sistema",
   "order": "fixed"
  },
  {
   "key": "K",
   "title": "SMTR · latencia secuencial",
   "note": "150 consultas en el recorrido de F. Medias por etapa con un índice precalculado.",
   "columns": [
    "Total ms",
    "Embedding ms",
    "Ranking ms",
    "Total p95 ms",
    "Solic./s"
   ],
   "rows": [
    [
     "Hybrid + F",
     354.483968,
     18.191738666666687,
     17.387367333333344,
     0.8043713333333395,
     28.060100000000148,
     54.970006898369334
    ]
   ],
   "sources": [
    [
     "Medición",
     "../mcp_lab/results/performance-hybrid-2026-12-19T17-35-47-083Z.json"
    ]
   ],
   "status": "Sistema",
   "order": "fixed"
  }
 ],
 "comparisons": [
  {
   "task": "ifeval",
   "label": "WSP V10",
   "base": 69.50092421441775,
   "value": 68.20702402957487,
   "delta": -1.2939001848428835,
   "relative": -1.8617021276595744,
   "interval": [
    -3.5120147874306866,
    0.9242144177449205
   ],
   "wins": 17,
   "losses": 24,
   "p": 0.34888887944907765
  },
  {
   "task": "ifeval",
   "label": "Next Hybrid",
   "base": 69.50092421441775,
   "value": 70.0554528650647,
   "delta": 0.5545286506469501,
   "relative": 0.7978723404255319,
   "interval": [
    -1.6635859519408598,
    2.9574861367837286
   ],
   "wins": 23,
   "losses": 20,
   "p": 0.7607916425613439
  },
  {
   "task": "sickr",
   "label": "WSP V10",
   "base": 0.5358173465233598,
   "value": 0.5349589950563169,
   "delta": -0.0008583514670428283,
   "relative": -0.16019478887949873,
   "interval": [
    -0.0016464453742145585,
    -0.0002996726085427033
   ],
   "wins": null,
   "losses": null,
   "p": null
  },
  {
   "task": "sickr",
   "label": "Next Hybrid",
   "base": 0.5358173465233598,
   "value": 0.5384411532888852,
   "delta": 0.002623806765525427,
   "relative": 0.4896830575848179,
   "interval": [
    0.0013554130807142601,
    0.003474692905809339
   ],
   "wins": null,
   "losses": null,
   "p": null
  },
  {
   "task": "gsm8k",
   "label": "WSP V10",
   "base": 0.6065200909780136,
   "value": 0.6065200909780136,
   "delta": 0.0,
   "relative": 0.0,
   "interval": [
    -0.6065200909780136,
    0.530705079605762
   ],
   "wins": 7,
   "losses": 7,
   "p": 1.0
  },
  {
   "task": "gsm8k",
   "label": "Next Hybrid",
   "base": 0.6065200909780136,
   "value": 1.1372251705837755,
   "delta": 0.530705079605762,
   "relative": 87.5,
   "interval": [
    -0.2274450341167551,
    1.2130401819560275
   ],
   "wins": 15,
   "losses": 8,
   "p": 0.21003961563110352
  },
  {
   "task": "gsm8k_flexible",
   "label": "WSP V10",
   "base": 21.455648218347232,
   "value": 20.470053070507962,
   "delta": -0.9855951478392722,
   "relative": -4.593639575971731,
   "interval": [
    -2.9567854435178162,
    0.8339651250947675
   ],
   "wins": 76,
   "losses": 89,
   "p": 0.3502343653830733
  },
  {
   "task": "gsm8k_flexible",
   "label": "Next Hybrid",
   "base": 21.455648218347232,
   "value": 19.408642911296436,
   "delta": -2.047005307050796,
   "relative": -9.540636042402827,
   "interval": [
    -4.094010614101595,
    0.07581501137225288
   ],
   "wins": 89,
   "losses": 116,
   "p": 0.06912209170665908
  }
 ]
};
