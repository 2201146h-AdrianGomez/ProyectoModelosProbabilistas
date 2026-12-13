/* Archivo GENERADO por herramientas/generar-ejemplos-hmm.js — no editar a mano. */
window.RB = window.RB || {};
window.RB.EJEMPLOS_HMM = [
 {
  "id": "hmm1",
  "titulo": "Ejemplo 1 · Clima y paraguas (2 estados)",
  "estados": 2,
  "problema": "evaluacion",
  "modelo": {
   "nombre": "Clima y paraguas",
   "descripcion": "Un guardia de un edificio sin ventanas ve cada día si los visitantes traen paraguas; el clima (oculto) es Soleado o Lluvioso.",
   "estados": [
    "Soleado",
    "Lluvioso"
   ],
   "simbolos": [
    "Sin paraguas",
    "Con paraguas"
   ],
   "pi": [
    0.6,
    0.4
   ],
   "A": [
    [
     0.7,
     0.3
    ],
    [
     0.4,
     0.6
    ]
   ],
   "B": [
    [
     0.9,
     0.1
    ],
    [
     0.2,
     0.8
    ]
   ],
   "posiciones": null,
   "secuencias": []
  },
  "secuencias": [
   [
    "Sin paraguas",
    "Con paraguas"
   ],
   [
    "Sin paraguas",
    "Sin paraguas",
    "Con paraguas",
    "Sin paraguas",
    "Sin paraguas"
   ],
   [
    "Con paraguas",
    "Con paraguas",
    "Sin paraguas",
    "Sin paraguas",
    "Sin paraguas"
   ]
  ],
  "principal": [
   "Sin paraguas",
   "Con paraguas"
  ]
 },
 {
  "id": "hmm2",
  "titulo": "Ejemplo 2 · Clima y actividades (3 estados)",
  "estados": 3,
  "problema": "decodificacion",
  "modelo": {
   "nombre": "Clima y actividades",
   "descripcion": "Se conoce lo que hace una persona cada día (caminar, comprar o limpiar) y se quiere deducir el clima oculto.",
   "estados": [
    "Soleado",
    "Nublado",
    "Lluvioso"
   ],
   "simbolos": [
    "Caminar",
    "Comprar",
    "Limpiar"
   ],
   "pi": [
    0.5,
    0.3,
    0.2
   ],
   "A": [
    [
     0.6,
     0.3,
     0.1
    ],
    [
     0.3,
     0.4,
     0.3
    ],
    [
     0.2,
     0.3,
     0.5
    ]
   ],
   "B": [
    [
     0.6,
     0.3,
     0.1
    ],
    [
     0.3,
     0.4,
     0.3
    ],
    [
     0.1,
     0.3,
     0.6
    ]
   ],
   "posiciones": null,
   "secuencias": []
  },
  "secuencias": [
   [
    "Caminar",
    "Caminar",
    "Comprar",
    "Limpiar",
    "Limpiar"
   ],
   [
    "Caminar",
    "Caminar",
    "Comprar",
    "Comprar",
    "Caminar",
    "Caminar"
   ],
   [
    "Caminar",
    "Caminar",
    "Comprar",
    "Limpiar",
    "Comprar",
    "Caminar"
   ]
  ],
  "principal": [
   "Caminar",
   "Caminar",
   "Comprar",
   "Limpiar",
   "Limpiar"
  ]
 },
 {
  "id": "hmm3",
  "titulo": "Ejemplo 3 · Desgaste de una máquina (4 estados)",
  "estados": 4,
  "problema": "aprendizaje",
  "modelo": {
   "nombre": "Desgaste de una máquina",
   "descripcion": "El estado interno de la máquina (Nueva, Buena, Desgastada, Falla) no se ve; solo se mide el sonido del sensor.",
   "estados": [
    "Nueva",
    "Buena",
    "Desgastada",
    "Falla"
   ],
   "simbolos": [
    "Silencio",
    "Zumbido",
    "Vibración"
   ],
   "pi": [
    0.7,
    0.2,
    0.1,
    0
   ],
   "A": [
    [
     0.8,
     0.15,
     0.05,
     0
    ],
    [
     0,
     0.7,
     0.25,
     0.05
    ],
    [
     0,
     0,
     0.7,
     0.3
    ],
    [
     0,
     0,
     0,
     1
    ]
   ],
   "B": [
    [
     0.8,
     0.15,
     0.05
    ],
    [
     0.5,
     0.4,
     0.1
    ],
    [
     0.2,
     0.4,
     0.4
    ],
    [
     0.05,
     0.25,
     0.7
    ]
   ],
   "posiciones": null,
   "secuencias": []
  },
  "secuencias": [
   [
    "Silencio",
    "Silencio",
    "Zumbido",
    "Vibración",
    "Vibración"
   ],
   [
    "Silencio",
    "Silencio",
    "Zumbido",
    "Silencio",
    "Vibración",
    "Zumbido"
   ],
   [
    "Zumbido",
    "Zumbido",
    "Silencio",
    "Zumbido",
    "Zumbido",
    "Zumbido"
   ],
   [
    "Zumbido",
    "Zumbido",
    "Vibración",
    "Vibración",
    "Vibración",
    "Zumbido"
   ]
  ],
  "principal": [
   "Silencio",
   "Silencio",
   "Zumbido",
   "Vibración",
   "Vibración"
  ]
 },
 {
  "id": "hmm4",
  "titulo": "Ejemplo 4 · Ejercicio 7 de la guía (5 estados)",
  "estados": 5,
  "problema": "evaluacion",
  "modelo": {
   "nombre": "Guía ejercicio 7",
   "descripcion": "Modelo del ejercicio 7 de la guía de estudio (5 estados, 3 símbolos, π uniforme), observación v2, v1, v3, v2. Resultado correcto P(O|λ)=0.00909798 (la guía usa b₂(v1)=0.6 en un paso y obtiene 0.01173, pero la fila del estado 2 de B es 0.2, 0.4, 0.4).",
   "estados": [
    "S1",
    "S2",
    "S3",
    "S4",
    "S5"
   ],
   "simbolos": [
    "v1",
    "v2",
    "v3"
   ],
   "pi": [
    0.2,
    0.2,
    0.2,
    0.2,
    0.2
   ],
   "A": [
    [
     0.4,
     0.3,
     0.1,
     0.1,
     0.1
    ],
    [
     0.2,
     0.4,
     0.1,
     0.2,
     0.1
    ],
    [
     0.1,
     0.1,
     0.5,
     0.2,
     0.1
    ],
    [
     0.1,
     0.2,
     0.2,
     0.4,
     0.1
    ],
    [
     0.05,
     0.05,
     0.1,
     0.1,
     0.7
    ]
   ],
   "B": [
    [
     0.5,
     0.3,
     0.2
    ],
    [
     0.2,
     0.4,
     0.4
    ],
    [
     0.6,
     0.3,
     0.1
    ],
    [
     0.4,
     0.4,
     0.2
    ],
    [
     0.7,
     0.2,
     0.1
    ]
   ],
   "posiciones": null,
   "secuencias": []
  },
  "secuencias": [
   [
    "v2",
    "v1",
    "v3",
    "v2"
   ],
   [
    "v1",
    "v3",
    "v1",
    "v1",
    "v2"
   ],
   [
    "v3",
    "v3",
    "v1",
    "v2",
    "v2"
   ]
  ],
  "principal": [
   "v2",
   "v1",
   "v3",
   "v2"
  ]
 },
 {
  "id": "hmm5",
  "titulo": "Ejemplo 5 · Ejercicio 8 de la guía (6 estados)",
  "estados": 6,
  "problema": "decodificacion",
  "modelo": {
   "nombre": "Guía ejercicio 8",
   "descripcion": "Modelo del ejercicio 8 de la guía de estudio (6 estados, 4 símbolos), observación v3, v1, v4, v2. El camino más probable es S1, S1, S1, S1 con probabilidad 0.0001125.",
   "estados": [
    "S1",
    "S2",
    "S3",
    "S4",
    "S5",
    "S6"
   ],
   "simbolos": [
    "v1",
    "v2",
    "v3",
    "v4"
   ],
   "pi": [
    0.25,
    0.2,
    0.2,
    0.15,
    0.1,
    0.1
   ],
   "A": [
    [
     0.5,
     0.3,
     0.1,
     0.05,
     0.03,
     0.02
    ],
    [
     0.2,
     0.4,
     0.2,
     0.1,
     0.05,
     0.05
    ],
    [
     0.1,
     0.2,
     0.4,
     0.15,
     0.1,
     0.05
    ],
    [
     0.05,
     0.1,
     0.15,
     0.5,
     0.15,
     0.05
    ],
    [
     0.03,
     0.05,
     0.1,
     0.2,
     0.5,
     0.12
    ],
    [
     0.02,
     0.03,
     0.05,
     0.1,
     0.2,
     0.6
    ]
   ],
   "B": [
    [
     0.3,
     0.3,
     0.2,
     0.2
    ],
    [
     0.2,
     0.4,
     0.2,
     0.2
    ],
    [
     0.2,
     0.2,
     0.4,
     0.2
    ],
    [
     0.2,
     0.2,
     0.2,
     0.4
    ],
    [
     0.15,
     0.25,
     0.3,
     0.3
    ],
    [
     0.1,
     0.2,
     0.3,
     0.4
    ]
   ],
   "posiciones": null,
   "secuencias": []
  },
  "secuencias": [
   [
    "v3",
    "v1",
    "v4",
    "v2"
   ],
   [
    "v4",
    "v3",
    "v1",
    "v2",
    "v1"
   ],
   [
    "v2",
    "v3",
    "v1",
    "v1",
    "v2"
   ]
  ],
  "principal": [
   "v3",
   "v1",
   "v4",
   "v2"
  ]
 }
];
