# Musical RAG v1.1 · qué conviene probar en Studio

22 de diciembre de 2026 · [Diagnóstico, fuentes y consignas](v11-diagnostico.md) · [Protocolo](v11-protocolo.md) · [Reproducción](../experiments/v11/README.md)

**Decisión.** Mantener el generador actual de Studio. Probar en Experimental la representación de eventos y el plan previo de G con validación estricta y control de repetición. G entregó siete secuencias distintas para siete casos válidos y obtuvo la mejor nota media de las propuestas válidas del experimento principal. B fue la más confiable para producir un archivo, aunque reutilizó la misma plantilla completa en ocho consignas. No hay evidencia de superioridad auditiva. La versión de investigación no modifica el producto.

## Comparación principal

Todas las propuestas con respuesta identificaron DeepSeek-V4-Flash mediante el perfil auto, temperatura 0,55 y tope de 128 tokens de salida por llamada. Se rotó el orden de las variantes entre consignas. Los resultados de D y X se reutilizan para elegir E, revisar F y estimar variación. G suma a D un plan independiente para la misma consigna. Primero se aplicó el criterio registrado. Después se agregó una comprobación de colapso entre consignas que no altera ninguna nota.

| Variante | GP5 / 10 | Operativa | Válidos | Común | Secuencias distintas | Llamadas | Media s | Tokens entrada / salida |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| B · RAG descriptivo | 10 | 76,90 | 76,90 | 75,73 | 3 | 10 | 2,89 | 445 / 66 |
| F · revisión del ganador | 8 | 65,54 | 81,92 | 81,04 | 6 | 30 | 8,68 | 1811 / 173 |
| E · dos candidatos y selección | 8 | 63,18 | 78,97 | 77,93 | 6 | 22 | 6,41 | 1228 / 121 |
| G · D con planificación | 7 | 58,81 | 84,01 | 83,24 | 7 | 20 | 13,43 | 892 / 83 |
| C · B con perfil | 7 | 55,21 | 78,88 | 77,84 | 3 | 12 | 5,27 | 551 / 68 |
| A · sin memoria | 8 | 49,30 | 61,62 | 61,62 | 8 | 12 | 2,68 | 312 / 67 |
| D · C con dos ejemplos | 6 | 45,35 | 75,58 | 74,39 | 6 | 10 | 2,42 | 646 / 63 |
| X · réplica de D | 6 | 47,61 | 79,34 | 78,26 | 4 | 12 | 4,00 | 582 / 59 |

Operativa imputa cero al caso sin archivo. Válidos promedia sólo éxitos. Común elimina los cinco puntos de recuperación para comparar en la misma escala incluso con A. Los conteos de secuencias eliminan el tempo y la transposición de octava fijados en la consigna. Los costes son por pedido, salvo llamadas totales equivalentes para diez casos. Incluyen intentos de transporte y pasos compartidos. No sumar las filas para calcular el consumo facturado. Sólo se cuentan tokens informados. La latencia suma el tiempo de cada solicitud, sin pausas de cuota, perfil local ni escritura de archivos. Una planificación de G tardó 84,95 s. La mediana acumulada de sus casos válidos fue 4,54 s.

### Qué cambió al sumar cada componente

| Contraste | Pares válidos | Cambio medio común | Mejora / empate / retroceso |
|---|---:|---:|---:|
| A → B | 8 | +11,95 | 6 / 0 / 2 |
| B → C | 7 | +0,56 | 1 / 6 / 0 |
| C → D | 4 | +2,91 | 2 / 0 / 2 |
| D → X | 4 | +1,83 | 1 / 2 / 1 |
| D → E | 6 | +1,89 | 1 / 5 / 0 |
| E → F | 8 | +3,10 | 2 / 6 / 0 |
| D → G | 5 | +7,32 | 4 / 0 / 1 |

- **Contexto.** B tuvo más variedad dentro de cada tablatura que A según la métrica, pero los casos 01, 03, 04, 05, 06, 07, 09 y 10 compartieron el mismo patrón completo. Nueve de diez incluyeron literalmente el ejemplo de sintaxis en al menos un compás. La puntuación alta de originalidad frente a la biblioteca es compatible con copiar un ejemplo inventado.
- **Perfil y ejemplos.** Seis de siete pares B/C válidos fueron idénticos. D dio secuencias diferentes entre pedidos, pero cuatro rechazos. En los cuatro pares válidos de D y X la diferencia absoluta media fue 3,85 puntos, mayor que el incremento medio de C a D. Muestras pequeñas y distintas impiden atribuir ese incremento al método.
- **Selección.** E rescató 03 y 10 al disponer de un segundo candidato. En 01, 04, 06 y 09 hubo dos opciones válidas. El ganador superó al promedio de ambas por 1,92 puntos comunes en media. En 05 hubo una propuesta inválida y un fallo del proveedor. En 07 fallaron las dos propuestas. No se inventó un borrador para F en esos casos. El selector comparte rasgos con el evaluador. Esta dependencia favorece E.
- **Revisión.** F repitió seis borradores. En 02 agregó trémolo y subió 8,95 puntos. En 06 incorporó let ring y ganó 15,87 sin resolver en Mi. En ambos casos cambió la articulación y se conservaron las puntuaciones agregadas de melodía y armonía. Una revisión por pedido no prueba que varias revisiones sucesivas converjan.
- **Plan.** El encadenamiento G produjo propuestas distintas de D en los cinco pares y mejoró cuatro. Frente al promedio D/X, en los cuatro tríos válidos ganó 10,18 puntos de media. La diferencia incluye una nueva muestra del modelo y una llamada adicional. La traza conserva el plan efectivo. Su cumplimiento formal requiere revisión humana.

### Auditoría de errores

La ronda principal v11b, sin H, consumió 84 solicitudes reales y 44.684 tokens declarados. De 84 solicitudes hubo 7 errores HTTP, cuatro 429 y tres 502. Hubo 10 planes válidos y 67 respuestas de composición con estructura JSON aceptada. Entre esas 67 se rechazaron 9 por cantidad de celdas, 3 por grados fuera del vocabulario y 3 por prolongaciones inválidas. Los 52 resultados válidos más ocho selecciones reutilizadas dieron 60 GP5 rotulados. Se deduplicaron 33 ejemplos para escucha dentro de cada consigna antes del control H. El preensayo v11 descartado sumó diez solicitudes separadas. El ajuste a una sola llamada cada 16,5 segundos estabilizó el resto del ensayo principal. No se sorteó el límite del proveedor.

Las notas no miden por sí solas calidad musical. El cierre en Mi y la variedad de posiciones iniciales no establecen coherencia funcional. El test de originalidad compara la voz más grave de ocho ataques y sus transposiciones con el conjunto de pistas no percusivas. Las notas repetidas pueden generar coincidencias triviales. El método ignora ritmos idénticos con notas distintas. Las metas automáticas no reconocen un género ni confirman técnica real de mano derecha. Una ventana recuperada no implica influencia causal sobre la respuesta. Los pares con fallos excluidos sufren sesgo de supervivencia.

## Control posterior H y comprobación de archivos

Se comparó el texto enviado en cada par C/H. Sólo se retiró el ejemplo de sintaxis. Ambas series entregaron 7 GP5 de 10. C produjo tres secuencias distintas entre siete piezas y H produjo siete. Seis respuestas de C y ninguna de H contenían el compás de muestra. Sin embargo, H obtuvo 44,02 operativos, 62,89 sobre válidos y 61,01 comunes. En seis pares válidos, H perdió cinco y ganó uno con diferencia media de −21,38 puntos comunes. Las tres respuestas rechazadas usaron sufijos, nombres de nota o cadenas con duraciones incompatibles. H costó 10 solicitudes, 9,50 s de media, 2,55 s de mediana entre éxitos y 528 / 76 tokens medios de entrada / salida. Se probó después de las demás variantes. La observación justifica evaluar ejemplos de gramática sin una melodía completa, con orden aleatorio y réplicas.

En total, v11b con H contabilizó 94 solicitudes con 45.380 tokens de entrada y 5.340 de salida declarados por el proveedor. El preensayo fallido está separado. Los 67 GP5 rotulados incluyen selecciones, réplicas y controles. En 1.967 eventos no se observaron cambios de altura, duración, posición ni marcas en la relectura de PyGuitarPro. TuxGuitar pudo importar los 67 sin divergencias en los campos comparados. Esto mide la fidelidad de eventos aceptados. No representa notas rechazadas ni decisiones que la gramática nunca permitió formular.

**Control de originalidad para escucha.** 01A, 09A y 05H coinciden literalmente en todas las ventanas de ocho ataques con alguna pista, por repetir una sola altura. En 03H la cobertura transpuesta llegó al 100 % y en 07A al 82 %. No equivalen a citas de una obra completa. Revisar estas piezas especialmente y no tratar el resto como certificados de originalidad. La prueba de escucha aún no se realizó.

## Qué escuchar y cómo seguir

Para una escucha sin conocer las etiquetas, empezar con `RAG/private/v11b/escucha.zip`. Contiene 40 GP5 con título neutro, sin duplicados de una misma consigna, y una planilla sin puntuaciones. La clave de correspondencia está separada en blind-key.json. Abrir después index.html y los CSV de ranking. La serie X se conserva para auditar selección. Sólo entra en la escucha cuando resulta elegida como E o coincide con otra salida incluida.

Para una revisión dirigida comparar 09G con 09B por contraste, 02E con 02F por trémolo, 06E con 06F por la pérdida de dos terceras y 07G con 07B por tapping. La igualdad de puntuación armónica de 06E y 06F pese a la eliminación de voces es una limitación concreta del criterio automático.

**Próxima decisión.** Empezar por [el plan priorizado](v11-fase2.md). Si el objetivo es rapidez y una primera maqueta, B es el control de referencia. Para variedad y ajuste al pedido priorizar G con protección contra plantillas. Cinco de sus siete éxitos aún contienen el compás de ejemplo. No desplegarlo por defecto hasta comparar réplicas, coste y preferencias de escucha. Mantener el refinamiento como intervención selectiva.
