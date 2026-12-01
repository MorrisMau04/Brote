/* Consejos de la guía de cultivo (C): un consejo por paso, del 0 (siembra) al 14 (cosecha).
   Se cargan en la tabla Consejos la primera vez que arranca el servidor y el administrador los edita.
   Único cambio de texto respecto a C: el paso 13 decía "Mañana tu huerto estará listo"; como ahora
   el paso se escala con los días reales de cada hierba, dice "En unos días". */
module.exports = [
  [0, "Siembra", "Siembra tus semillas", "Humedece el sustrato, reparte las semillas sobre la superficie y cúbrelas con una capa delgada de tierra.", "Rocía hasta que la tierra se vea húmeda, sin encharcar."],
  [1, "Siembra", "Mantén la humedad", "Coloca la maceta cerca de una ventana con luz, pero sin sol directo. Si el ambiente es seco, cúbrela con plástico transparente.", "Una rociada por la mañana."],
  [2, "Siembra", "Las semillas están despertando", "Las semillas están absorbiendo agua para germinar. No dejes que la superficie se seque.", "Una rociada por la mañana y otra por la tarde si hace calor."],
  [3, "Germinación", "¡Salieron los primeros brotes!", "Retira el plástico si lo usaste y deja que los brotes reciban luz indirecta abundante.", "Rocía la tierra alrededor de los brotes, no sobre ellos."],
  [4, "Germinación", "Brotes derechos", "Gira la maceta un cuarto de vuelta para que los brotes no se inclinen hacia la ventana.", "Una rociada al día."],
  [5, "Germinación", "Riega desde abajo", "Pon agua en el plato de la maceta durante 10 minutos; la fibra de coco la absorbe sin mojar los tallos.", "Riego por el plato, 10 minutos."],
  [6, "Germinación", "Revisa el drenaje", "Retira el agua que quede en el plato. Las raíces necesitan aire además de agua.", "Solo si la tierra se siente seca al tocarla."],
  [7, "Primeras hojas", "Aparecen las hojas verdaderas", "Después de las dos primeras hojitas salen las hojas con la forma de cada hierba. Toma una foto para tu diario.", "Riego por el plato cada dos días."],
  [8, "Primeras hojas", "Dales espacio", "Si hay brotes muy juntos, corta los más débiles a ras de la tierra para que los demás crezcan mejor.", "Riego por el plato cada dos días."],
  [9, "Primeras hojas", "Más luz", "Tu huerto necesita de 5 a 6 horas de luz al día. Si la ventana es oscura, acércalo a la más iluminada.", "Revisa la humedad metiendo un dedo en la tierra."],
  [10, "Crecimiento", "Crecimiento acelerado", "Las plantas ya crecen varios milímetros al día. Sigue girando la maceta cada dos días.", "Riego por el plato cada dos días."],
  [11, "Crecimiento", "Siente el aroma", "Frota suavemente una hoja entre tus dedos: el aroma indica que la planta está sana.", "Riego por el plato cada dos días."],
  [12, "Crecimiento", "Cuidado con el exceso de agua", "Si ves hojas amarillas, deja secar la tierra un día antes de volver a regar.", "Solo si la tierra se siente seca."],
  [13, "Crecimiento", "Prepara la cosecha", "Ten listas unas tijeras limpias. En unos días tu huerto estará listo para la primera cosecha.", "Riego ligero por el plato."],
  [14, "Cosecha", "¡Hora de cosechar!", "Corta las hojas de arriba dejando al menos dos pares en cada tallo. La planta seguirá creciendo y dará más cosechas.", "Riega después de cosechar para que se recupere."],
];
