"""Curated figures. Each block keeps the original evaluator and units together."""
AI = ('Ai2 · tablas 12, 16 y 17', 'https://allenai.org/papers/olmicro#page=42')
SP = ('Sphota · tabla 7.1', 'https://arxiv.org/html/2612.19228v2#S7.T1')
LIQ = ('Liquid AI · 350M', 'https://huggingface.co/LiquidAI/LFM2.5-350M#benchmarks')
SMALL = ('Liquid AI · 230M', 'https://huggingface.co/LiquidAI/LFM2.5-230M#benchmarks')
META = ('Meta · evaluación R1.5', 'https://huggingface.co/facebook/MobileLLM-R1.5-950M#evaluation')
FUNCTION = ('Google · FunctionGemma', 'https://huggingface.co/google/functiongemma-270m-it#evaluation')
SNOW = [('Snowflake · '+size.upper(), 'https://huggingface.co/Snowflake/snowflake-arctic-embed-'+size+
         '/blob/'+rev+'/README.md') for size, rev in [
             ('s', 'e596f507467533e48a2e17c007f0e1dacc837b33'),
             ('m', 'fc74610d18462d218e312aa986ec5c8a75a98152')]]

# Name, M parameters, mean, MC STEM, MC non-STEM, Gen QA, mathematics, coding.
BASE = [
    ['SmolLM2-135M', 135, 18.3, 24.8, 28.1, 35.9, 1.4, 1.2],
    ['LFM2.5-230M-Base', 230, 27.1, 43.9, 45.7, 32.7, 9.3, 3.8],
    ['Gemma 3 270M', 268, 18.2, 24.5, 28.5, 35.5, 1.3, 1.5],
    ['Olmicro 275M', 275, 27.4, 39.0, 44.0, 40.9, 7.8, 5.4],
    ['Granite 4.0 H 350M', 340, 31.5, 36.4, 40.2, 44.7, 16.3, 20.1],
    ['Granite 4.0 350M', 352, 30.6, 35.5, 35.9, 47.7, 15.4, 18.7],
    ['LFM2.5-350M-Base', 354, 30.5, 46.9, 48.6, 37.0, 14.0, 5.8],
    ['SmolLM2-360M', 362, 22.4, 25.3, 28.5, 48.3, 3.5, 6.2],
    ['Olmicro 450M', 454, 34.1, 45.1, 51.1, 47.1, 17.6, 9.7],
    ['Qwen2.5-0.5B', 494, 39.1, 51.2, 55.4, 47.2, 23.7, 17.8],
    ['Falcon-H1 0.5B', 521, 48.5, 59.5, 62.6, 50.8, 46.9, 22.8],
    ['Qwen3-0.6B-Base', 596, 47.1, 57.5, 62.4, 52.1, 40.6, 23.0],
    ['Qwen3.5-0.8B-Base', 773, 43.9, 58.1, 64.4, 52.4, 30.6, 14.2],
    ['Olmicro 810M', 810, 41.5, 53.0, 61.0, 54.9, 24.4, 14.3],
    ['Gemma 3 1B', 1000, 22.3, 25.8, 27.5, 51.9, 1.9, 4.2],
]

# Mean (16 metrics), macro mean (6 groups), IFEval PS/PL/IS/IL, GSM8K, MBPP, HumanEval.
CHAT = [
    ['Sphota-240M', 240, 54.82, 49.08, 79.1, 81.7, 85.6, 87.4, 43.4, 18, 17.1],
    ['LFM2-700M', 742.489, 50.81, 46.53, 65.6, 68.6, 75.3, 77.6, 47, 15.2, 21.3],
    ['LFM2.5-350M', 354.484, 47.65, 39.40, 71.7, 75.2, 80.2, 83, 8.3, 17, 15.9],
    ['MiniCPM4-0.5B', 433.874, 44.58, 40.52, 49.5, 55.3, 61.5, 67, 33.7, 1.6, 7.3],
    ['Qwen3-0.6B', 596.05, 46.63, 40.13, 58.2, 62.3, 67.9, 71.5, 7.8, 32.8, 40.9],
    ['Gemma 3 270M IT', 268.098, 32.46, 26.64, 25.7, 27.4, 38.4, 39.9, 0.1, 10.4, 14.6],
    ['MobileLLM-R1-360M', 359, 27.05, 21.80, 17.7, 18.9, 30.2, 31.9, 0, 0, 7.3],
]

# GSM8K, MATH500, LiveCodeBench v6. Post-trained, with different specializations.
REASONING = [
    ['SmolLM2-135M-Instruct', 135, 2.4, 3, 0],
    ['MobileLLM-R1-140M', 140, 4.1, 6.2, 1.7],
    ['MobileLLM-R1.5-140M', 140, 8.3, 16, 1.5],
    ['Gemma 3 270M IT', 268.098, 8.4, 6.8, 0],
    ['SmolLM2-360M-Instruct', 362, 8.1, 3.4, 0.7],
    ['MobileLLM-R1-360M', 359, 24.5, 28.4, 5.1],
    ['MobileLLM-R1.5-360M', 359, 52.8, 63.4, 8.6],
    ['Qwen2.5-0.5B-Instruct', 494.033, 48.1, 31.2, 3.6],
    ['Qwen3-0.6B', 596.05, 79.2, 73, 14.9],
    ['MobileLLM-R1-950M', 949, 67.5, 74, 19.9],
    ['MobileLLM-R1.5-950M', 949, 82.6, 86.6, 29.1],
    ['Gemma 3 1B IT', 999.886, 62.9, 45.4, 2],
]

# GPQA Diamond, MMLU-Pro, IFEval, IFBench, Multi-IF, BFCL v3/v4, CaseReportBench.
LIQUID = [
    ['LFM2.5-230M', 229.693, 25.41, 20.25, 71.71, 38.40, 37.70, 43.26, 21.03, 22.51],
    ['LFM2.5-350M', 354.484, 30.64, 20.01, 76.96, 40.69, 44.92, 44.11, 21.86, 32.45],
    ['LFM2-350M', 354.484, 27.58, 19.29, 64.96, 18.20, 32.92, 22.95, 12.29, 11.67],
    ['Granite 4.0 H 350M', 340.332, 22.32, 13.14, 61.27, 17.22, 28.70, 43.07, 13.28, 12.44],
    ['Granite 4.0 350M', 352.380, 25.91, 12.84, 53.48, 15.98, 24.21, 39.58, 13.73, 0.84],
    ['Qwen3.5-0.8B Instruct', 873.439, 27.41, 37.42, 59.94, 22.87, 41.68, 35.08, 18.70, 13.83],
    ['Qwen3.5-0.8B Thinking', 873.439, 19.29, None, 32.93, 22, 26.44, 39.64, 25.39, 0.39],
    ['Gemma 3 1B IT', 999.886, 23.89, 14.04, 63.49, 20.33, 44.25, 16.61, 7.17, 2.28],
]
