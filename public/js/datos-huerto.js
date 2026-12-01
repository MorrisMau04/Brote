/* ==========================================================================
   Brote – Datos del huerto (fuente única, compartida por navegador y servidor)
   Fusiona los catálogos de los tres proyectos:
     · Hierbas: tiempos de B (más completos: riego, descanso entre cortes) con los
       textos de humedad de A y las horas de luz que usaba "Luz de mi ventana" (B).
     · Síntomas: los 9 de B (causas y acciones en lista, pista según el registro de
       riego) + el apartado "Para evitarlo" de A.
     · Etapas de la guía visual (C): cuatro ilustraciones, con días calculados por hierba.
   Se carga como <script> en la página (window.BroteDatos) y con require() en Node.
   Para agregar una hierba basta con sumar un bloque en HIERBAS.
   ========================================================================== */
(function (raiz, fabrica) {
  const datos = fabrica();
  if (typeof module === "object" && module.exports) module.exports = datos;
  else raiz.BroteDatos = datos;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // germina: día típico en que brota · germinaRango: [mínimo, máximo]
  // cosecha: días hasta la primera cosecha · entreCosechas: descanso entre cortes
  // riegoCada: días entre riegos con la planta ya nacida (guía: manda el sustrato)
  // luzHoras: [ideal, mínimo aceptable, exceso] horas de sol directo
  const HIERBAS = {
    albahaca: {
      nombre: "Albahaca", emoji: "🌿",
      germina: 7, germinaRango: [5, 10], cosecha: 45, entreCosechas: 10, riegoCada: 2,
      luzHoras: [6, 4, 10], luzNota: "Pide mucho sol.",
      humedad: "Deja que se seque 1–2 cm de la superficie entre riegos.",
      luz: "Dale al menos 6 horas de luz y protégela del frío: la albahaca sufre por debajo de unos 10 °C.",
      alCosechar: "Corta los tallos justo arriba de un par de hojas y quita las flores para que siga produciendo. No cortes más de un tercio de la planta.",
    },
    cilantro: {
      nombre: "Cilantro", emoji: "🍃",
      germina: 10, germinaRango: [7, 14], cosecha: 40, entreCosechas: 14, riegoCada: 2,
      luzHoras: [4, 2.5, 7], luzNota: "Con demasiado sol y calor se espiga: dale sombra en la tarde.",
      humedad: "Mantén la tierra con humedad pareja, sin encharcar.",
      luz: "Le bastan 4 o 5 horas de luz. Con mucho calor se espiga (le salen flores), así que evita el sol fuerte del mediodía.",
      alCosechar: "Corta primero las hojas de afuera y deja el centro. No cortes más de un tercio. Siembra otra tanda cada 3 semanas, porque se espiga con el calor.",
    },
    hierbabuena: {
      nombre: "Hierbabuena", emoji: "🌱",
      germina: 14, germinaRango: [10, 21], cosecha: 65, entreCosechas: 12, riegoCada: 2,
      luzHoras: [4, 2.5, 9], luzNota: "Tolera sombra parcial y no se quema fácil.",
      humedad: "La tierra debe sentirse siempre ligeramente húmeda.",
      luz: "Le sientan bien 4 a 6 horas de luz y tolera sombra parcial. Le gusta el sustrato húmedo, pero sin encharcar.",
      alCosechar: "Corta los tallos arriba de un par de hojas: mientras más cortas, más se ramifica. Mantenla en su maceta, porque se extiende mucho.",
    },
  };

  // agua: "exceso" | "falta" | "ambos" | null → decide si se revisa el registro de riego (B)
  // evitar: prevención (A)
  const SINTOMAS = [
    {
      id: "amarillas", titulo: "Hojas amarillas", agua: "exceso",
      causas: ["Exceso de riego o mal drenaje: es la causa más común.", "Poca luz.", "Falta de nutrientes, si ya pasaron varias semanas con el mismo sustrato."],
      acciones: [
        "Mete un dedo 2 cm en el sustrato: si sigue húmedo, espera antes de volver a regar.",
        "Revisa que la maceta tenga agujeros y que no se quede agua en el plato.",
        "Acércala a una ventana con más luz.",
        "Si ya tiene más de 5 o 6 semanas, agrégale un poco de abono líquido diluido a la mitad.",
      ],
      evitar: "Haz la prueba del dedo antes de cada riego en lugar de regar por calendario.",
    },
    {
      id: "marchita", titulo: "Hojas caídas o marchitas", agua: "ambos",
      causas: ["Falta de agua: el sustrato está seco y la maceta pesa poco.", "Exceso de agua: la raíz se ahoga y la planta se ve caída aunque el sustrato esté empapado.", "Calor o sol muy fuerte a mediodía."],
      acciones: [
        "Mete un dedo 2 cm en el sustrato. Si está seco, riega hasta que escurra agua: suele recuperarse en pocas horas.",
        "Si está empapado, deja de regar y saca el agua del plato; no la riegues hasta que se seque la capa de arriba.",
        "Si fue por calor, muévela a luz indirecta durante las horas fuertes.",
      ],
      evitar: "Revisa la humedad cada mañana, sobre todo en días de calor.",
    },
    {
      id: "espigada", titulo: "Tallos largos, delgados y pálidos", agua: null,
      causas: ["Poca luz: la planta se estira buscándola."],
      acciones: [
        "Pásala a la ventana más luminosa que tengas (busca 4 a 6 horas de luz o más). Usa «¿Le da el sol a mi ventana?» para comparar.",
        "Gira la maceta de vez en cuando para que crezca derecha.",
        "Pellizca las puntas de albahaca o hierbabuena para que se ramifiquen en vez de estirarse. Los tallos ya estirados no se enderezan, pero lo nuevo saldrá más compacto.",
      ],
      evitar: "Un lugar con luz de ventana casi todo el día es mejor que una repisa lejos de ella.",
    },
    {
      id: "puntas", titulo: "Puntas o bordes secos y marrones", agua: "falta",
      causas: ["Riego irregular: el sustrato se seca por completo entre riegos.", "Aire muy seco, corrientes o sol directo fuerte a través del vidrio.", "Exceso de abono (se acumulan sales)."],
      acciones: [
        "Riega con más constancia, sin dejar que el sustrato se seque del todo.",
        "Aléjala de corrientes de aire, calefactores o del vidrio que quema al mediodía.",
        "Si abonaste mucho, riega abundante una vez para enjuagar el sustrato y pausa el abono.",
        "Corta las puntas dañadas; no se recuperan, pero las hojas nuevas saldrán sanas.",
      ],
      evitar: "Riega hasta que escurra un poco de agua y espera a que la superficie se seque antes de volver a hacerlo.",
    },
    {
      id: "moho", titulo: "Moho blanco o algodonoso en el sustrato", agua: "exceso",
      causas: ["Demasiada humedad y poco aire.", "Sustrato que no drena o riego diario sin necesidad."],
      acciones: [
        "Retira con una cuchara la capa con moho y tírala.",
        "Deja secar la superficie y riega menos.",
        "Ventila el lugar y no cubras la maceta una vez que las plantas ya nacieron. La luz también ayuda.",
        "No consumas hojas que tengan moho.",
      ],
      evitar: "Riega en la base, no sobre las hojas, y deja que la superficie se seque entre riegos.",
    },
    {
      id: "nogermina", titulo: "No sale nada después de sembrar", agua: null,
      causas: [
        "Aún es pronto: algunas semillas tardan más de lo que se espera (la hierbabuena es lenta).",
        "Sustrato seco, o tan encharcado que las semillas se pudren.",
        "Lugar muy frío.",
        "Semillas demasiado profundas o viejas.",
      ],
      acciones: [
        "Mantén el sustrato húmedo como una esponja escurrida, con un rocío ligero a diario.",
        "Ponla en un lugar templado (20–25 °C) y luminoso, sin sol directo fuerte.",
        "Espera hasta unos días después del máximo normal antes de resembrar.",
        "Si no sale nada, siembra de nuevo en poca cantidad y cubre las semillas con una capa fina de sustrato.",
      ],
      evitar: "No entierres las semillas más de lo que indica la guía y no dejes que la superficie se seque.",
      extra: "germinacion", // pista calculada con los días de la planta (B)
    },
    {
      id: "plagas", titulo: "Hojas con agujeros, manchas o bichitos", agua: null,
      causas: ["Pulgones o mosca blanca (revisa el envés de las hojas).", "Caracoles u orugas, si hay agujeros grandes.", "Hongos por hojas que se quedan mojadas."],
      acciones: [
        "Aísla la planta para que no pase a las demás.",
        "Quita los bichos a mano o con un chorro suave de agua.",
        "Rocíala con una cucharadita de jabón neutro por litro de agua y repite cada 3 días; enjuaga las hojas antes de comerlas.",
        "Riega al nivel del sustrato, sin mojar las hojas, y por la mañana.",
      ],
      evitar: "Inspecciona tus hierbas cuando riegues y no amontones macetas: con más aire hay menos plagas.",
    },
    {
      id: "lenta", titulo: "Crece muy lento o se ve pálida", agua: null,
      causas: ["Poca luz.", "Frío.", "Sustrato agotado o maceta ya chica para el tamaño de la planta."],
      acciones: [
        "Dale más luz y revisa que no esté en un lugar frío.",
        "Después de 5 o 6 semanas, agrega abono líquido diluido a la mitad cada 2 semanas.",
        "Si las raíces salen por los agujeros, pásala a una maceta más grande.",
      ],
      evitar: "Anota en tu diario una foto por semana: comparar fotos permite notar a tiempo que el crecimiento se frenó.",
    },
    {
      id: "flores", titulo: "Le salieron flores o espigas", agua: null,
      causas: ["Es la etapa de floración: la planta siente que ya es adulta o que hace mucho calor.", "En el cilantro es muy común con calor."],
      acciones: [
        "En albahaca y hierbabuena, pellizca las flores en cuanto las veas para que siga haciendo hojas.",
        "En cilantro ya no vale la pena frenarlo: deja que semille (las semillas secas se usan como especia, el coriandro) y siembra una tanda nueva.",
        "Cosecha pronto las hojas que quedan.",
      ],
      evitar: "Cosecha seguido, porque cortar las puntas retrasa la floración. Resiembra el cilantro cada 3–4 semanas.",
    },
  ];

  // Guía visual de 4 etapas (C). Los días se calculan con la hierba elegida.
  const ETAPAS_GUIA = [
    { titulo: "Siembra", dia: () => 0, texto: "Reparte las semillas sobre el sustrato húmedo y cúbrelas con una capa delgada. Coloca la maceta cerca de una ventana con luz.", alt: "Maceta recién sembrada con semillas sobre la tierra" },
    { titulo: "Germinación", dia: (h) => h.germinaRango[0], texto: "Aparecen los primeros brotes. Riega con un rociador una vez al día, sin encharcar la tierra.", alt: "Maceta con un brote pequeño de dos hojas" },
    { titulo: "Primeras hojas", dia: (h) => Math.round(h.cosecha * 0.4), texto: "Las plantas ya tienen hojas verdaderas. Gira la maceta cada dos días para que crezcan derechas.", alt: "Maceta con una planta de varias hojas" },
    { titulo: "Primera cosecha", dia: (h) => h.cosecha, texto: "Corta las hojas de arriba con tijeras limpias. La planta sigue creciendo y te da más cosechas.", alt: "Maceta con albahaca, cilantro y hierbabuena listas para cosechar" },
  ];

  // Pasos de la guía de consejos (C): 15 consejos, del paso 0 (siembra) al 14 (cosecha).
  // C los usaba como "días 0–14". Unificado: el paso se escala con los días reales de cada hierba,
  // así el consejo nunca contradice la etapa de la planta (p. ej. "salieron los brotes" coincide con la germinación).
  const PASOS_GUIA = 14;
  function pasoGuia(dias, cosecha) {
    if (!(dias >= 0)) return null;
    const total = cosecha > 0 ? cosecha : PASOS_GUIA;
    return Math.max(0, Math.min(PASOS_GUIA, Math.round((PASOS_GUIA * dias) / total)));
  }

  return { HIERBAS, SINTOMAS, ETAPAS_GUIA, PASOS_GUIA, pasoGuia };
});
