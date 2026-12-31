import ForceGraph2D from 'react-force-graph-2d';
import React, { useMemo, useRef, useState, useEffect } from 'react';
import { FiShare2, FiMaximize } from 'react-icons/fi';
import { useApp } from '../../AppContext';
import { descomponerOpinion, claveOpinion, tieneOpinion } from '../../opinion';

const VisualizadorGrafo = ({ data }) => {
  const { t, userName } = useApp();
  const fgRef = useRef();
  //const containerRef = useRef(); // Referencia para medir el contenedor
  const [zoomPercent, setZoomPercent] = useState(100);
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });

  const gData = useMemo(() => {
    const links = data.relaciones.map(r => ({
      source: r.origen,
      target: r.destino,
      label: r.relacion?.replace(/ns0__/g, '') || "",
      tipo: r.tipo,
      texto_ref: r.texto_ref,
      // El resumen la trae como opinion_tecnico y resultado como opinion
      opinion: r.opinion_tecnico ?? r.opinion ?? ''
    }));

    // Varias relaciones distintas pueden unir el mismo par de nodos: un objeto
    // robado está a la vez en belongsTo y en usedByOwner con su dueño. Con una
    // curvatura única se dibujarían una encima de otra y solo se vería la
    // última, así que se reparte la curvatura a un lado y otro del eje.
    const porPar = new Map();
    links.forEach(l => {
      const clave = [l.source, l.target].sort().join('\u0000');
      if (!porPar.has(clave)) porPar.set(clave, []);
      porPar.get(clave).push(l);
    });
    porPar.forEach(grupo => {
      if (grupo.length === 1) {
        grupo[0].curvatura = 0.2;      // una sola: como hasta ahora
        return;
      }
      grupo.forEach((l, i) => {
        const nivel = Math.floor(i / 2) + 1;
        l.curvatura = (i % 2 === 0 ? 1 : -1) * 0.25 * nivel;
      });
    });

    return {
      nodes: data.nodos.map(n => ({
        id: n.nombre,
        etiquetas: n.etiquetas,
        propiedades: n.propiedades,
        opinion: n.opinion_tecnico ?? n.opinion ?? ''
      })),
      links
    };
  }, [data]);

  useEffect(() => {
    if (fgRef.current && gData.nodes.length > 0) {
      // FUERZAS PARA MÁXIMA EXPANSIÓN
      // Aumentamos la repulsión para que los nodos se separen más
      fgRef.current.d3Force('charge').strength(-1200);
      
    //   // Fuerza de centrado para que no se pierdan fuera del lienzo
    //   fgRef.current.d3Force('center').strength(0.05);
      
      // Forzamos el centro exacto basado en las dimensiones del canvas
      fgRef.current.d3Force('center', window.d3?.forceCenter(dimensions.width / 2, dimensions.height / 2));
      
      // Añadimos colisión para evitar solapamientos
      fgRef.current.d3Force('collide', window.d3?.forceCollide(35));

      setTimeout(() => {
        // Ajuste con padding mínimo (10px) para ocupar todo el espacio
        if (fgRef.current && typeof fgRef.current.zoomToFit === 'function') {
          fgRef.current.zoomToFit(600, 50); // 600ms de animación, 50px de padding
        }
        setZoomPercent(Math.round(fgRef.current.zoom() * 100));
      }, 800);
    }
  }, [gData, dimensions]);

  // 1. EFECTO PARA MEDIR EL CONTENEDOR AUTOMÁTICAMENTE
  useEffect(() => {
    const updateSize = () => {
      if (fgRef.current) {
        // setDimensions({
        //   width: fgRef.current.offsetWidth,
        //   height: fgRef.current.offsetHeight
        // });
        setDimensions({
          width:  window.innerWidth,
          height:  window.innerWidth
        });
        console.log("Dimension: " + fgRef.current.offsetWidth + ":" + fgRef.current.offsetHeight)
        console.log("Other dimensions" + window.innerWidth + ":" + window.innerHeight)
      }
    };
    console.log("Hola caracola" + fgRef.current)
    // Medimos al montar
    updateSize();

    // Volvemos a medir si la ventana cambia de tamaño
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Definimos una función para determinar el color según el tipo
  const getColorPorTipo = (tipo) => {
    const t = tipo?.toString().toLowerCase().trim();
    if (t === 'necessary') return '#006400'; // Verde (o el color que prefieras para "ok")
    if (t === 'surplus') return '#ff9800';   // Naranja
    if (t === 'created') return '#FF0000';   // Rojo
    return '#808080'; // Color por defecto (el lila que tenías)
  };

  // Bloque del bocadillo con la opinión del revisor que consulta: el símbolo,
  // su lectura en palabras y los valores de creencia e incertidumbre.
  const bloqueOpinion = (simbolo) => {
    if (!tieneOpinion(simbolo)) return '';
    const o = descomponerOpinion(simbolo);
    const clave = claveOpinion(simbolo);
    const etiqueta = clave ? t(`grafo.options.${clave}`) : simbolo;
    const valores = o
      ? `b=${o.b.toFixed(2)} &middot; u=${o.u.toFixed(2)} &middot; E=${o.proyeccion.toFixed(2)}`
      : '';
    return `
      <hr style="margin: 8px 0; border: 0; border-top: 1px solid #555" />
      <div>
        <strong style="color: #ce93d8;">${t('grafo.cols.opinion')} (${userName}):</strong>
        <span style="font-family: monospace;">${simbolo}</span>
        <div style="font-size: 11px; color: #ddd;">${etiqueta}</div>
        <div style="font-size: 11px; color: #bbb;">${valores}</div>
      </div>`;
  };

  // Patrón de línea según el tipo de relación
  const getDashPorTipo = (tipo) => {
    const t = tipo?.toString().toLowerCase().trim();
    if (t === 'surplus') return [6, 3];   // Rayas discontinuas
    if (t === 'created') return [1, 3];   // Puntos
    return null;                          // Continua (necessary y resto)
  };

  const handleZoom = (transform) => {
    setZoomPercent(Math.round(transform.k * 100));
  };

  return (
    // <div className="resultado-card" style={{ height: '500px', padding: '0', position: 'relative', overflow: 'hidden' }}>
    <div className="resultado-card" style={{ padding: '0', position: 'relative', overflow: 'hidden' }}>
      {/* Controles de Zoom e Info */}
      <div style={{ position: 'absolute', top: 15, right: 15, zIndex: 10, display: 'flex', gap: '10px' }}>
        <div style={{ background: '#1976d2', color: 'white', padding: '5px 15px', borderRadius: '20px', fontWeight: 'bold', boxShadow: '0 2px 5px rgba(0,0,0,0.2)' }}>
          Zoom: {zoomPercent}%
        </div>
      </div>

      {/* <button 
        onClick={() => fgRef.current.zoomToFit(500, 10)}
        style={{ position: 'absolute', top: '20px', left: '20px', padding: '10px 20px', backgroundColor: '#fff', border: '1px solid #1976d2', borderRadius: '30px', color: '#1976d2', fontWeight: 'bold', cursor: 'pointer', zIndex: 10 }}
      >
        <FiMaximize /> {t('grafo.adjust')}
      </button> */}

      <ForceGraph2D
        ref={fgRef}
        graphData={gData}
        width={window.innerWidth * 0.9} 
        flex={1}// height={500}
        height={window.innerHeight * 0.9}
        onZoom={handleZoom}
        d3AlphaDecay={0.05} // Simulación más lenta para que se expandan mejor
        d3VelocityDecay={0.7}
        cooldownTicks={150}
        
        // --- RENDERIZADO DE NODOS CON TEXTO FIJO ---
        nodeCanvasObject={(node, ctx, globalScale) => {
          // 2. Recortar nombre visual a 10 caracteres
          const labelCompleto = node.id;
          const labelVisual = labelCompleto.length > 8 
            ? labelCompleto.substring(0, 8) + '...' 
            : labelCompleto;
          // Dividimos por globalScale para que el tamaño visual sea siempre el mismo
          const fontSize = 14 / globalScale; 
          ctx.font = `${fontSize}px Sans-Serif`;

          // --- LÓGICA DE COLORES POR PRELACIÓN ---
        let colorNodo = "#1976d2"; // Azul por defecto

        if (node.id?.toLowerCase() === "no_name") {
            colorNodo = "#9e9e9e"; // Gris para nodos sin nombre
        } else if (node.etiquetas?.includes("Report")) {
            colorNodo = "#ec7c26"; // Verde para Report
        } else if (node.etiquetas?.includes("StolenGoods")) {
            colorNodo = "#e8cd61"; // Naranja para StoolenGoods
        } else if (node.etiquetas?.includes("Accused")) {
            colorNodo = "#f44336"; // Rojo para Accused
        } else if (node.etiquetas?.includes("Victim")) {
            colorNodo = "#03BB85"; // Rojo para Victim
        } 
          
          // Círculo del nodo
          const radioNodo = 10; // Aumenta este número para un círculo más grande
          ctx.beginPath();
          ctx.arc(node.x, node.y, radioNodo, 0, 2 * Math.PI, false);
          ctx.fillStyle = colorNodo;
          ctx.fill();

          // Anillo para los nodos sobre los que el revisor ha opinado. El
          // color del círculo ya codifica el tipo de nodo, así que la opinión
          // usa el contorno, que estaba libre.
          if (tieneOpinion(node.opinion)) {
            ctx.beginPath();
            ctx.arc(node.x, node.y, radioNodo + 4, 0, 2 * Math.PI, false);
            ctx.strokeStyle = '#8e24aa';
            ctx.lineWidth = 2.5 / globalScale;
            ctx.stroke();
          }

          // 3. Posicionar nombre a un lado del nodo
          // Determinamos si el texto va a la derecha o izquierda según su posición en el lienzo
          const sidePadding = (radioNodo + 5) / globalScale;
          const textX = node.x + sidePadding;

          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#333';
          ctx.fillText(labelVisual, textX, node.y);
        }}

        // --- RENDERIZADO DE RELACIONES CON TEXTO FIJO ---
        linkCanvasObjectMode={() => 'after'}
        linkCurvature={link => link.curvatura ?? 0.2}
        linkDirectionalArrowLength={3}

        // Aplicamos el color a la línea de la relación
        linkColor={link => getColorPorTipo(link.tipo)}
        
        // Aplicamos el color a la flecha
        linkDirectionalArrowColor={link => getColorPorTipo(link.tipo)}
        
        // Aplicamos el patrón de línea (discontinua / punteada)
        linkLineDash={link => getDashPorTipo(link.tipo)}
        linkWidth={1.5}

        linkCanvasObject={(link, ctx, globalScale) => {
          const start = link.source;
          const end = link.target;

          // Relación con opinión del revisor: se resalta con un halo del mismo
          // color, trazado continuo y ancho por detrás de la línea. No altera
          // la forma ni el patrón de guiones, así que el tipo de relación se
          // sigue leyendo igual. La opinión concreta se consulta en el bocadillo.
          if (tieneOpinion(link.opinion)) {
            const cps = link.__controlPoints;   // presente cuando hay curvatura

            ctx.save();
            // Lo ya pintado queda por encima: el halo rodea la línea en vez
            // de taparla (linkCanvasObjectMode es 'after').
            ctx.globalCompositeOperation = 'destination-over';
            ctx.strokeStyle = getColorPorTipo(link.tipo);
            ctx.globalAlpha = 0.28;
            ctx.lineWidth = 6;
            ctx.lineCap = 'round';
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.moveTo(start.x, start.y);
            if (cps && cps.length >= 2) {
              ctx.quadraticCurveTo(cps[0], cps[1], end.x, end.y);
            } else {
              ctx.lineTo(end.x, end.y);
            }
            ctx.stroke();
            ctx.restore();
          }

          const label = link.label;
          const fontSize = 12 / globalScale; // Tamaño constante
          ctx.font = `${fontSize}px Sans-Serif`;
          
          // Punto medio de la curva (t = 0,5 de la cuadrática), no de la
          // cuerda: si no, las etiquetas de las relaciones que unen el mismo
          // par de nodos caerían todas en el mismo sitio.
          const cpsTexto = link.__controlPoints;
          const textPos = (cpsTexto && cpsTexto.length >= 2)
            ? {
                x: 0.25 * start.x + 0.5 * cpsTexto[0] + 0.25 * end.x,
                y: 0.25 * start.y + 0.5 * cpsTexto[1] + 0.25 * end.y
              }
            : {
                x: start.x + (end.x - start.x) / 2,
                y: start.y + (end.y - start.y) / 2
              };

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#666';
          // Fondo blanco para legibilidad del tipo de relación
          const textWidth = ctx.measureText(label).width;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
          ctx.fillRect(textPos.x - textWidth / 2, textPos.y - fontSize / 2, textWidth, fontSize);
          
          ctx.fillStyle = '#d32fba'; // Color distintivo para la relación
          ctx.fillText(label, textPos.x, textPos.y);
        }}
        
        

        nodeLabel={node => `
        <div style="background: rgba(0,0,0,0.85); color: #fff; padding: 10px; border-radius: 6px; border: 1px solid #1976d2;">
            <strong style="color: #64b5f6; font-size: 13px;">ID:</strong> ${node.id}<br/>
            <strong style="color: #ffb74d;">Etiquetas:</strong> ${node.etiquetas}<br/>
            <hr style="margin: 5px 0; border-top: 1px solid #555" />
            <small>${node.propiedades || 'Sin propiedades'}</small>
            ${bloqueOpinion(node.opinion)}
        </div>
        `}

        // linkLabel={link => `
        // <div style="background: rgba(45,45,45,0.9); color: #fff; padding: 8px; border-radius: 4px; border: 1px solid #f44336;">
        //     <strong>Relación:</strong> ${link.label}<br/>
        //     <hr style="margin: 5px 0; border-top: 1px solid #666" />
        //     <div style="font-size: 11px; font-style: italic; max-width: 250px;">
        //     ${link.texto_ref || 'Ver tabla para más detalles'}
        //     </div>
        // </div>
        // `}
        // --- DENTRO DE ForceGraph2D ---
        linkLabel={link => {
          // Verificamos si los datos existen y no son "None" o vacíos
          const tieneTipo = link.tipo && link.tipo.toString().toLowerCase() !== 'none' && link.tipo !== "";
          const tieneRef = link.texto_ref && link.texto_ref.toString().toLowerCase() !== 'none' && link.texto_ref !== "";

          return `
            <div style="background: rgba(45,45,45,0.95); color: #fff; padding: 12px; border-radius: 8px; border: 1px solid #1976d2; box-shadow: 0 4px 15px rgba(0,0,0,0.3); font-family: sans-serif;">
                <strong style="color: #64b5f6; font-size: 13px;">Relación:</strong> 
                <span style="font-size: 13px;">${link.label}</span>
                
                <hr style="margin: 8px 0; border: 0; border-top: 1px solid #555" />
                
                ${tieneTipo ? `
                  <div style="margin-bottom: 5px;">
                    <strong style="color: #81c784;">Tipo:</strong> ${link.tipo}
                  </div>
                ` : ''}

                ${tieneRef ? `
                  <div style="max-width: 300px; line-height: 1.4;">
                    <strong style="color: #ffb74d;">Referencias:</strong> 
                    <div style="font-size: 11px; font-style: italic; margin-top: 4px; color: #ddd; background: rgba(0,0,0,0.2); padding: 5px; border-radius: 4px;">
                      ${link.texto_ref}
                    </div>
                  </div>
                ` : ''}
                
                ${!tieneTipo && !tieneRef && !tieneOpinion(link.opinion)
                    ? '<small style="color: #888;">Sin detalles adicionales</small>' : ''}
                ${bloqueOpinion(link.opinion)}
            </div>
          `;
        }}
      />
    </div>
  );
};

export default VisualizadorGrafo;