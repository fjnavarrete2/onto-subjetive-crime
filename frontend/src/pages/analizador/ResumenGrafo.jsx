import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  useReactTable, 
  getCoreRowModel, 
  getFilteredRowModel, 
  getPaginationRowModel, 
  flexRender 
} from '@tanstack/react-table';
import { FiArrowLeft, FiSearch, FiLayers, FiShare2 } from 'react-icons/fi';

import Tippy from '@tippyjs/react';
import 'tippy.js/dist/tippy.css';
import 'tippy.js/animations/shift-away.css';

import './Analizador.css';
import VisualizadorGrafo from './VisualizadorGrafo';
import { useApp } from '../../AppContext';
import axios from 'axios';
import { API_URL } from '../../config';
import { describirError } from '../../errores';

const DataTable = ({ data, columns, title, icon: Icon }) => {
  const { t } = useApp();
  const [globalFilter, setGlobalFilter] = useState('');

  const table = useReactTable({
    data,
    columns,
    state: { globalFilter },
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: {
      pagination: {
        pageSize: 10, 
      },
    },
  });

  return (
    <div className="resultado-card" style={{ maxWidth: '100%', marginBottom: '30px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
        <h3><Icon style={{ marginRight: '10px' }} /> {title}</h3>
        <div className="search-container">
          <FiSearch />
          <input
            value={globalFilter ?? ''}
            onChange={e => setGlobalFilter(e.target.value)}
            placeholder={t('common.search')}
            className="table-search-input"
          />
        </div>
      </div>

      <div className="table-responsive">
        <table className="status-table">
          <thead>
            {table.getHeaderGroups().map(headerGroup => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map(header => (
                  <th key={header.id}>
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map(row => (
              <tr key={row.id}>
                {row.getVisibleCells().map(cell => (
                  <td key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="pagination-controls" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '15px' }}>
        <div className="page-size-selector">
          <span style={{ fontSize: '0.85rem', marginRight: '8px' }}>{t('common.pagination.show')}</span>
          <select
            value={table.getState().pagination.pageSize}
            onChange={e => {
              table.setPageSize(Number(e.target.value))
            }}
            className="select-pagination"
          >
            {[5, 10, 20, 50].map(pageSize => (
              <option key={pageSize} value={pageSize}>
                {pageSize} {t('common.pagination.rows')}
              </option>
            ))}
          </select>
        </div>
        <div className="pagination-navigation">
          <button onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>
            {t('common.pagination.prev')}
          </button>
          <span style={{ margin: '0 10px', fontSize: '0.85rem' }}>
           {t('common.pagination.page_of')} {table.getState().pagination.pageIndex + 1} {t('common.pagination.page_of2')} {table.getPageCount()}
          </span>
          <button onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>{t('common.pagination.next')}</button>
        </div>
      </div>
    </div>
  );
};


// Simbolos de opinion admitidos por ontology.util: el primer caracter es la
// creencia (T implicita si se omite, X indeterminada, F falsa) y el resto la
// incertidumbre (! ~ ? ?? ???). Mientras el revisor no opine, lo que afirma el
// sistema se da por cierto, de ahi que '!' sea el valor mostrado por defecto.
const OPCIONES_OPINION = [
  ['!',   'cierto'],
  ['~',   'ligeramente_dudoso'],
  ['?',   'dudoso'],
  ['??',  'muy_dudoso'],
  ['???', 'completamente_inseguro'],
  ['X~',  'ligeramente_inseguro'],
  ['X?',  'inseguro'],
  ['X??', 'muy_inseguro'],
  ['F?',  'podria_ser_falso'],
  ['F~',  'posiblemente_falso'],
  ['F!',  'falso_confirmado'],
];

const SelectorOpinion = ({ valor, onChange, t }) => (
  <select
    value={valor || '!'}
    onChange={(e) => onChange(e.target.value)}
    className="select-pagination"
    style={{ padding: '4px 8px', fontSize: '0.85rem' }}
  >
    {OPCIONES_OPINION.map(([simbolo, clave]) => (
      <option key={simbolo} value={simbolo}>
        {simbolo} - {t(`grafo.options.${clave}`)}
      </option>
    ))}
  </select>
);

export default function ResumenGrafo() {
  const navigate = useNavigate();
  const { t, userName } = useApp();
  const [data, setData] = useState({ nodos: [], relaciones: [] });
  const [nombreAtestado, setNombreAtestado] = useState("");

  useEffect(() => {
    const raw = sessionStorage.getItem('datos_resumen_grafo');
    if (raw) {
      const parsedData = JSON.parse(raw);
      
      const relacionesFormateadas = (parsedData.relaciones || []).map(rel => ({
        referencia: rel[0],
        origen: rel[1],
        relacion: rel[2],
        destino: rel[3],
        tipo:  rel[4],
        // Tupla del backend: (referencia, origen, relacion, destino, tipo,
        // texto_referencia, opinion). La opinion va en la 6 y el texto en la 5.
        opinion_tecnico: rel[6] || '',
        texto_ref: rel[5]
        
         
      }));

      // // Imprime el array completo mapeado
      // console.log('Relaciones y Opiniones Técnicas cargadas:', relacionesFormateadas);

      // // Opcional: si quieres ver solo la relación y la opinión limpia en tabla por consola
      // console.table(relacionesFormateadas.map(r => ({
      //   Origen: r.origen,
      //   Relacion: r.relacion,
      //   Destino: r.destino,
      //   Opinion: r.opinion_tecnico || 'Sin opinión'
      // })));

      const nodosFormateados = (parsedData.nodos || []).map(nodo => ({
        nombre: nodo[0],
        etiquetas: nodo[1],
        propiedades: nodo[2],
        // recuperar_nodos devuelve la opinion como cuarto campo
        opinion_tecnico: nodo[3] || ''
      }));

      setNombreAtestado(parsedData.name || "");
      setData({
        relaciones: relacionesFormateadas,
        nodos: nodosFormateados
      });

    }
  }, []);

  // EVENTO DE CAMBIO DE OPINIÓN TÉCNICA
  //
  // La opinión se emite siempre sobre el grafo base, por lo que se guarda sin
  // 'article' y el backend la propaga a los subgrafos de todos los artículos.
  // Si el guardado falla se revierte el valor anterior, para que lo que se ve
  // en pantalla coincida siempre con lo que hay en el grafo.
  const handleOpinionChange = useCallback(async (relacionRow, nuevaOpinion) => {
    const mismaRelacion = (item) =>
      item.origen === relacionRow.origen &&
      item.relacion === relacionRow.relacion &&
      item.destino === relacionRow.destino;

    const opinionAnterior = relacionRow.opinion_tecnico ?? '';

    const aplicar = (valor) => setData(prevData => ({
      ...prevData,
      relaciones: prevData.relaciones.map(item =>
        mismaRelacion(item) ? { ...item, opinion_tecnico: valor } : item
      )
    }));

    aplicar(nuevaOpinion);

    try {
      const formData = new FormData();
      formData.append("root_name", nombreAtestado);
      formData.append("user_name", userName);
      formData.append("opinion", nuevaOpinion);
      formData.append("origen", relacionRow.origen);
      formData.append("relacion", relacionRow.relacion);
      formData.append("destino", relacionRow.destino);

      const response = await axios.post(`${API_URL}/salvarOpinion/`, formData);
      console.log(
        `Opinión guardada en ${response.data.actualizados} relación(es):`,
        relacionRow.origen, relacionRow.relacion, relacionRow.destino,
        '->', nuevaOpinion
      );
    } catch (err) {
      console.error("Error al guardar la opinión:", err);
      aplicar(opinionAnterior);
      alert(describirError(err));
    }
  }, [nombreAtestado, userName]);

  // Misma mecánica para la opinión sobre un nodo. El backend la propaga a
  // todas sus réplicas en los subgrafos de cada artículo.
  const handleOpinionNodoChange = useCallback(async (nodoRow, nuevaOpinion) => {
    const mismoNodo = (item) => item.nombre === nodoRow.nombre;
    const opinionAnterior = nodoRow.opinion_tecnico ?? '';

    const aplicar = (valor) => setData(prevData => ({
      ...prevData,
      nodos: prevData.nodos.map(item =>
        mismoNodo(item) ? { ...item, opinion_tecnico: valor } : item
      )
    }));

    aplicar(nuevaOpinion);

    try {
      const formData = new FormData();
      formData.append("root_name", nombreAtestado);
      formData.append("user_name", userName);
      formData.append("opinion", nuevaOpinion);
      formData.append("nodo", nodoRow.nombre);

      const response = await axios.post(`${API_URL}/salvarOpinion/`, formData);
      console.log(
        `Opinión guardada en ${response.data.actualizados} nodo(s):`,
        nodoRow.nombre, '->', nuevaOpinion
      );
    } catch (err) {
      console.error("Error al guardar la opinión del nodo:", err);
      aplicar(opinionAnterior);
      alert(describirError(err));
    }
  }, [nombreAtestado, userName]);

  const renderMultiLineTooltip = (texto) => {
    if (!texto) return null;
    const frases = texto.split('|');
    
    return (
      <div style={{ textAlign: 'left', padding: '5px' }}>
        {frases.map((frase, index) => (
          <div key={index} style={{ 
            marginBottom: index === frases.length - 1 ? 0 : '8px',
            fontSize: '0.8rem',
            lineHeight: '1.4',
            borderLeft: '2px solid #1976d2',
            paddingLeft: '8px'
          }}>
            {frase.trim()}
          </div>
        ))}
      </div>
    );
  };

  const colRelaciones = useMemo(() => [
    { 
      header: t('grafo.cols.ref'), 
      accessorKey: 'referencia', 
      cell: (info) => {
        const valor = info.getValue();
        const textoReferencia = info.row.original.texto_ref;

        if (!valor || valor.toString().toLowerCase() === 'none' || valor.toString().trim() === '') {
          return null;
        }

        return (
          <div className="ref-circle-container">
            <Tippy 
              content={renderMultiLineTooltip(textoReferencia)} 
              theme="custom-opaque" 
              animation="shift-away"
              allowHTML={true}
              maxWidth={400}
              interactive={true}
            >
              <span className="ref-circle-badge" style={{ cursor: 'pointer' }}>
                {valor}
              </span>
            </Tippy>
          </div>
        );
      }
    },
    { header: t('grafo.cols.origin'), accessorKey: 'origen' },
    { header: t('grafo.cols.relation'), accessorKey: 'relacion', cell: info => <span className="badge-rel">{info.getValue()?.replace(/ns0__/g, '')}</span> },
    { header: t('grafo.cols.dest'), accessorKey: 'destino' },
    {
      header: t('grafo.cols.opinion') || 'Opinión Técnico',
      accessorKey: 'opinion_tecnico',
      cell: (info) => (
        <SelectorOpinion
          valor={info.getValue()}
          onChange={(valor) => handleOpinionChange(info.row.original, valor)}
          t={t}
        />
      )
    }
  ], [t, handleOpinionChange]);

  const colNodos = useMemo(() => [
    { header: t('grafo.cols.element'), accessorKey: 'nombre', cell: info => <strong>{info.getValue()}</strong> },
    { header: t('grafo.cols.labels'), accessorKey: 'etiquetas' },
    { header: t('grafo.cols.props'), accessorKey: 'propiedades', cell: info => <span style={{ fontSize: '0.8rem', color: '#666' }}>{info.getValue()}</span> },
    {
      header: t('grafo.cols.opinion'),
      accessorKey: 'opinion_tecnico',
      cell: (info) => (
        <SelectorOpinion
          valor={info.getValue()}
          onChange={(valor) => handleOpinionNodoChange(info.row.original, valor)}
          t={t}
        />
      )
    },
  ], [t, handleOpinionNodoChange]);

  return (
    <div className="atestados-wrapper full-width">
      <div className="header-view">
        <button className="btn archivo-btn" onClick={() => navigate('/analizador')}>
          <FiArrowLeft /> {t('common.back')}
        </button>
        <h1>{t('resumen_tabla.summary_view_title')} {nombreAtestado ? `'${nombreAtestado}'` : ''}</h1>
      </div>

      <div className="resumen-container-vertical" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        
        <div style={{ width: '100%', height: '500px', background: '#fff', borderRadius: '8px', border: '1px solid #ddd', overflow: 'hidden' }}>
          <VisualizadorGrafo data={data} />
        </div>

        <DataTable 
          title={t('resumen_tabla.panel.rows.summary')}
          data={data.relaciones} 
          columns={colRelaciones} 
          icon={FiShare2} 
        />

        <DataTable 
          title={t('resumen_tabla.panel.rows.nodes')}
          data={data.nodos} 
          columns={colNodos} 
          icon={FiLayers} 
        />
        
      </div>
    </div>
  );
}
