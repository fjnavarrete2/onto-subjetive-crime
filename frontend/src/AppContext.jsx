import { createContext, useState, useContext } from 'react';
import translations from './translations.json'; // Importa el JSON anterior

const AppContext = createContext();

export const AppProvider = ({ children }) => {
  const [file, setFile] = useState(null);
  const [debugJson, setDebugJson] = useState(null); // Para mostrar el JSON
  const [language, setLanguage] = useState('es'); // 'es' o 'en'
  const [userName, setUserName] = useState('Usuario_1');

  // Revisores disponibles para las pruebas de evaluacion. El revisor no es una
  // cuenta: es la cadena con la que se guardan las opiniones en el grafo
  // ('revisor:simbolo'), de modo que basta con poder elegirla.
  const REVISORES = Array.from({ length: 12 }, (_, i) => `Usuario_${i + 1}`);
  const [actionStatus, setActionStatus] = useState({
    referencias: { status: 'esperando', msg: '-' },
    resumen: { status: 'esperando', msg: '-' },
    resultado: { status: 'esperando', msg: '-' }
  });

  // Función de traducción
  const t = (path) => {
    const keys = path.split('.');
    let result = translations[language];
    keys.forEach(key => {
        result = result ? result[key] : path;
    });
    return result || path;
  };

  const toggleLanguage = () => setLanguage(prev => prev === 'es' ? 'en' : 'es');

  return (
    <AppContext.Provider value={{ 
      language, setLanguage, t, toggleLanguage,
      file, setFile, actionStatus, setActionStatus,debugJson, setDebugJson,
      userName, setUserName, REVISORES 
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => useContext(AppContext);