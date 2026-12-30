import os
from neo4j import GraphDatabase
from fastapi import HTTPException

# Configuración de conexión (Ajustar según entorno)
NEO4J_URI=os.getenv("NEO4J_URI")
NEO4J_USER=os.getenv("NEO4J_USER")
NEO4J_PASSWORD=os.getenv("NEO4J_PASSWORD")

# Namespace de tu ontología
NS_URI = os.getenv("NS_URI")
PREFIX = os.getenv("PREFIX")

ROOT_CLASS = os.getenv("ROOT_CLASS")
label_root_class = f"ns0__{ROOT_CLASS}"

class Neo4jManager:
    _initialized = False

    def __init__(self):
        self.driver = GraphDatabase.driver(
            NEO4J_URI, 
            auth=(NEO4J_USER, NEO4J_PASSWORD),
            encrypted=False  # Añade esto para evitar errores de certificados en local
        )

    def close(self):
        self.driver.close()

   
    def import_turtle(self, turtle_file_path, llm_type, root_name: str):
        """Importa el fichero .ttl usando el plugin n10s."""
        # FORZAMOS el reseteo antes de importar
        self.ensure_initialized(root_name, force_reset=True)

        print(f"✔ Inicializado import_turtle... file_uri:{turtle_file_path} ")
        if not os.path.exists(turtle_file_path):
            raise HTTPException(
                status_code=404, 
                detail=f"Fichero no encontrado en la ruta: {turtle_file_path}"
            )
        
        file_uri = turtle_file_path
        # Si la ruta empieza por /home, es de WSL. 
        # La traducimos para que el Neo4j de Windows la encuentre
        if turtle_file_path.startswith("/app/"): #Viene del docker
            # Reemplaza 'Ubuntu' por el nombre exacto de tu distro si no es esa
            win_path = turtle_file_path.replace("/app/import", "/import")
            file_uri = f"file://{win_path.replace(os.sep, '/')}"
        elif turtle_file_path.startswith("/home/"):
            # Reemplaza 'Ubuntu' por el nombre exacto de tu distro si no es esa
            win_path = turtle_file_path.replace("/home/", "//wsl.localhost/Ubuntu/home/")
            file_uri = f"file:///{win_path.replace(os.sep, '/')}"
        elif turtle_file_path.startswith("/mnt/"):
            # Reemplaza 'Ubuntu' por el nombre exacto de tu distro si no es esa
            win_path = turtle_file_path.replace("/mnt/", "//wsl.localhost/Ubuntu/mnt/")
            file_uri = f"file:///{win_path.replace(os.sep, '/')}"
        elif turtle_file_path.startswith("/tmp/"):
            # Reemplaza 'Ubuntu' por el nombre exacto de tu distro si no es esa
            win_path = turtle_file_path.replace("/tmp/", "//wsl.localhost/Ubuntu/tmp/")
            file_uri = f"file:///{win_path.replace(os.sep, '/')}"
        else:
            abs_path = os.path.abspath(turtle_file_path)
            file_uri = f"file://{abs_path.replace(os.sep, '/')}"

        print(f"✔ Arrancando import_turtle... file_uri:{file_uri} ")

        with self.driver.session() as session:
            if llm_type == "ttl":
                query = f"""
                CALL n10s.rdf.import.fetch("{file_uri}", "Turtle")
                YIELD terminationStatus, triplesLoaded, triplesParsed
                RETURN terminationStatus, triplesLoaded, triplesParsed
                """
            else:
                query = f"""
                CALL n10s.rdf.import.fetch("{file_uri}", "Turtle-star")
                YIELD terminationStatus, triplesLoaded, triplesParsed
                RETURN terminationStatus, triplesLoaded, triplesParsed
                """

            # result = session.run(query, path=file_uri)
            print(f"{query}")
            result = session.run(query)
            return result.single()

    def ensure_initialized(self, root_name: str, force_reset=False):
        """
        Controla el estado de Neosemantics.
        - Si force_reset=True: Borra todo (datos y config) y re-inicializa.
        - Si force_reset=False: Solo inicializa si nunca se ha hecho en esta sesión.
        """
        
        # Escenario: ¿Debemos ejecutar la limpieza? 
        # Entramos si se pide fuerza o si es la primera vez (self._initialized es False)
        if force_reset or not self._initialized:
            print(f"🔄 {'[RE-INICIALIZANDO]' if force_reset else '[PRIMERA INICIALIZACIÓN]'} Preparando Neo4j...")
            
            with self.driver.session() as session:
                # 1. BORRADO DE DATOS CON COMMIT
                # Usamos execute_write para asegurar que Neo4j confirme la eliminación de nodos
                def clear_data(tx):
                    # print("  🗑️ 1/5: Borrando datos existentes (DETACH DELETE)...")
                    # tx.run("MATCH (n) DETACH DELETE n")

                    print(f"  🗑️ 1/5: Borrando datos existentes de grafos denominados: {root_name} (DETACH DELETE)...")
                    query = f"""
                    MATCH (rootA:{label_root_class} {{name: '{root_name}'}})
                    CALL apoc.path.subgraphNodes(rootA, {{}})
                    YIELD node
                    DETACH DELETE node
                    return count(node)
                    """
                    res = tx.run(query). single()
                    print(f"  \t🗑️ 1/5: Borrados: {res} nodos...")
                
                session.execute_write(clear_data)
                
                # 2. SABER DE LA EXISTENCIA DE N10S 
                # Este paso es vital para que el siguiente 'init' no de error de "non-empty"
                try:
                    result = session.run("MATCH (gc:_GraphConfig) return count(gc) as gc_number").single()
                    gc_number = result["gc_number"]
                    print(f"  🧹 2/5: Configuración Neosemantics MATCH (gc:_GraphConfig) return count(gc)... {gc_number}")
                except Exception:
                    pass

                if gc_number != 1:
                    # 3. CREAR RESTRICCIÓN
                    print("  ✅ 3/5: Asegurando restricción de URI única...")
                    session.run("CREATE CONSTRAINT n10s_unique_uri IF NOT EXISTS FOR (r:Resource) REQUIRE r.uri IS UNIQUE")

                    # 4. INICIALIZACIÓN DE N10S (GraphConfig)
                    # Ahora que el grafo está vacío y no hay config, esto funcionará siempre.
                    print("  ⚙️ 4/5: Ejecutando n10s.graphconfig.init...")
                    session.run("CALL n10s.graphconfig.init({n10s_graph_import_rdfstar_enabled: true, handleVocabUris: 'SHORTEN' })") #
                    
                    # 5. REGISTRAR NAMESPACE
                    print(f"  🔗 5/5: Registrando prefijo '{PREFIX}' {NS_URI}...")
                    session.run("CALL n10s.nsprefixes.add($prefix, $uri)", prefix=PREFIX, uri=NS_URI)
                    print("✅ Neo4j está limpio y configurado.")
                else: 
                    print("  ✅ 3/5: Asegurando restricción de URI única... ya realizado.")
                    print("  ⚙️ 4/5: Ejecutando n10s.graphconfig.init... ya realizado.")
                    print(f"  🔗 5/5: Registrando prefijo '{PREFIX}' {NS_URI}... ya realizado.")
                    print(f"✅ Neo4j ha actualizado por los grafos denominados '{root_name}'.")
                
            self._initialized = True
        else:
            print("ℹ️ Neosemantics ya estaba inicializado en esta sesión. Saltando configuración.")


    def curar_datos(self, root_name: str):
        """
        Ejecuta las consultas de curación para simplificar nombres 
        y eliminar las URIs largas de los nodos.
        """
        self.ensure_initialized(root_name)
        
        # Consulta 1: Extraer el nombre corto de la URI
        query1 = f"""
        MATCH (n)
        WHERE n.uri IS NOT NULL
        SET n.name = replace(n.uri, "{NS_URI}", "")
        RETURN count(n) as procesados
        """
        
        # Consulta 2: Eliminar la propiedad uri
        query2 = """
        MATCH (n) 
        WHERE n.uri IS NOT NULL 
        SET n.uri = null 
        RETURN count(n) as limpiados
        """

        # Consulta 23: Eliminar la propiedad uri
        query3 = """
        MATCH (n: ns0__Report)-[r:rdf__type]->(p) DELETE r 
        RETURN count(r) as r_limpiados
        """

        # Consulta 4: Eliminar la propiedad uri
        query4 = """
        MATCH ()-[r:ns0__referencedIn | ns0__appliedIn | ns0__isThiefOf | ns0__isOwnerOf]-() DELETE r
        RETURN count(r) as r_limpiados
        """
        
        with self.driver.session() as session:
            res1 = session.run(query1).single()
            res2 = session.run(query2).single()
            res3 = session.run(query3).single()
            res4 = session.run(query4).single()
            return {
                "nombres_simplificados": res1["procesados"],
                "uris_eliminadas": res2["limpiados"],
                "types_eliminadas": res3["r_limpiados"],
                "types_eliminadas2": res4["r_limpiados"]
            }
    
    def generate_root(self, root_name: str, articles_list: list):
        """
        Clona el nodo raíz para cada artículo de la lista proporcionada.
        """
        self.ensure_initialized(root_name)

        print(f"✔ Inicializado generate_root... name:{root_name}")
        print(f"✔ Inicializado generate_root... articles_list:{articles_list}")

        query = f"""
        MATCH (rootA:{label_root_class} {{name: '{root_name}'}})
        WHERE rootA.article IS NULL
        AND NOT EXISTS {{
            MATCH (rootB:{label_root_class})
            WHERE rootB.article IS NOT NULL AND rootA.name = rootB.name
        }}
        WITH DISTINCT rootA.name AS name_to_clone
        UNWIND $laws_list AS law_name
        MATCH (original:{label_root_class})
        WHERE original.name = name_to_clone AND original.article IS NULL
        CALL apoc.refactor.cloneNodes([original], false) YIELD output
        SET output.article = 'ns0__' + law_name
        RETURN count(output) as total_clonados
        """
        
        with self.driver.session() as session:
            try:
                result = session.run(
                    query,  
                    laws_list=articles_list
                )
                record = result.single()
                return record["total_clonados"] if record else 0
            except Exception as e:
                print(f"❌ Error en Cypher generate_root: {e}")
                raise e
    
    def generate_subgraphs(self, root_name: str, articles_list: list):
        """
        Replica el grafo completo para cada artículo, conectándolo a su respectivo clon raíz.
        """
        self.ensure_initialized(root_name)

        query = f"""
        MATCH (n:{label_root_class} {{name: '{root_name}'}})
        WHERE n.article IS NOT NULL 
        AND NOT (n)--()
        WITH DISTINCT n.name AS name_to_clone
        UNWIND $laws_list AS law_name
        MATCH (rootA:{label_root_class} {{name: name_to_clone}}),
              (rootB:{label_root_class} {{name: name_to_clone, article: 'ns0__' + law_name}})
        WHERE rootA.article IS NULL
        
        // 2. Obtener todos los nodos y relaciones conectados al original
        CALL apoc.path.subgraphAll(rootA, {{relationshipFilter: '<|>'}})
        YIELD nodes, relationships
        
        // 3. Clonar el subgrafo y re-vincularlo al nuevo rootB
        CALL apoc.refactor.cloneSubgraph(
            nodes,
            relationships,
            {{standinNodes: [[rootA, rootB]]}}
        )
        YIELD input, output, error
        RETURN count(output) as elementos_clonados
        """
        
        with self.driver.session() as session:
            try:
                result = session.run(
                    query, 
                    laws_list=articles_list
                )
                record = result.single()
                return record["elementos_clonados"] if record else 0
            except Exception as e:
                print(f"❌ Error en Cypher generate_subgraphs: {e}")
                raise e
    
    def decorate_probabilities(self, root_name: str, articles_list: list):
        """
        Calcula y añade la probabilidad a priori para cada artículo en su respectivo subgrafo.
        """
        self.ensure_initialized(root_name)

        query = f"""
        MATCH (n:{label_root_class} {{name: '{root_name}'}})-[r]-()
        WHERE n.article IS NOT NULL 
        AND r.typeReportRelation is null
        WITH DISTINCT n.name AS name_to_decorate
        UNWIND $laws_list AS law_name
        MATCH (rootA:{label_root_class} {{name: name_to_decorate, article: 'ns0__' + law_name}})
        CALL ontology.util.addArticlePriorProbability(rootA, law_name)
        YIELD relations
        RETURN count(relations) as total_relaciones_prob
        """ 
        with self.driver.session() as session:
            try:
                result = session.run(
                    query,  
                    laws_list=articles_list
                )
                record = result.single()
                return record["total_relaciones_prob"] if record else 0
            except Exception as e:
                print(f"❌ Error en Cypher decorate_probabilities: {e}")
                raise e

    def recuperar_referencias(self, root_name: str) -> list[tuple]:
        """Recupera relaciones y las devuelve como una lista de tuplas."""
        
        # print(f"✔ Recuperando información del artículo: {article}")
        print(f"✔ Recuperando información del grafo '{root_name}'")

        query = f"""
        MATCH (rootA {{name:'{root_name}'}})
        WHERE rootA.article IS NULL
        CALL apoc.path.subgraphAll(rootA, {{relationshipFilter:'<|>'}})
        YIELD relationships
        UNWIND relationships AS rel
        WITH rel, startNode(rel) AS inicio, endNode(rel) AS fin
        WHERE rel.ns0__referencia IS NOT NULL
        RETURN 
        inicio.name AS nombre_origen,
        type(rel) AS tipo_relacion,  
        fin.name AS nombre_destino, 
        rel.ns0__referencia AS referencia
        ORDER BY nombre_origen, tipo_relacion, nombre_destino;
        """

        with self.driver.session() as session:
            result = session.run(query)
            # Convertimos cada registro en una tupla y los metemos en una lista
            lista_tuplas = [
                (record["nombre_origen"], 
                 record["tipo_relacion"], 
                 record["nombre_destino"], 
                 record["referencia"]) 
                for record in result
            ]
            return lista_tuplas  

    # Revisor que nunca emite opinion. subjetiveProbability toma entonces el
    # valor por defecto de cada relacion -cierto para las necessary, falso para
    # las surplus-, de modo que el resultado es la calificacion del sistema sin
    # intervencion humana, que es con lo que se contrasta la del revisor.
    REVISOR_SISTEMA = 'AV'

    def recuperar_resultados(self, name: str, user: str) -> list[tuple]:
        """Calificacion de cada articulo, sin opiniones y con las del revisor.

        subGraphSubjetiveProbability recorre el subgrafo del articulo y combina
        las opiniones con los operadores de logica subjetiva, devolviendo
        [proyeccion, incertidumbre, opinion, propiedades...]. Se invoca dos
        veces: con REVISOR_SISTEMA para obtener la calificacion sin
        intervencion, y con el revisor para obtener la suya.

        Devuelve (articulo, prob_sistema, incertidumbre, prob_subjetiva,
        opinion_subjetiva, propiedades).
        """

        print(f"\t\u2714 Calificacion de articulos para el revisor {user}")

        query = f"""
        MATCH (rootA:ns0__Report {{name: $name}})
        WHERE rootA.article IS NOT NULL
        CALL apoc.path.subgraphAll(rootA, {{relationshipFilter:'<|>'}})
        YIELD relationships

        WITH rootA.article AS article,
            ontology.util.subGraphSubjetiveProbability(relationships, $revisor_sistema) AS s_prob,
            ontology.util.subGraphSubjetiveProbability(relationships, $revisor) AS u_prob

        // 1. Extraemos los campos fijos por posición
        WITH article,
            s_prob[0] AS total_prob,
            u_prob[1] AS uncertainty,
            u_prob[0] AS subjetive_prob,
            u_prob[2] AS subjetive_opinion,
            // 2. Tomamos el resto de la lista (de la posición 3 en adelante)
            s_prob[3..] AS propiedades_raw

        // 3. Transformamos dinámicamente la lista de strings "Clave: Valor" en un Mapa
        WITH article, total_prob, uncertainty, subjetive_prob, subjetive_opinion,
            apoc.map.fromPairs([p IN propiedades_raw WHERE p CONTAINS ": " | [
                split(p, ": ")[0], // Parte izquierda -> Clave
                split(p, ": ")[1]  // Parte derecha -> Valor
            ]]) AS dynamic_prop

        // 4. Retornamos los fijos y el mapa con el resto
        RETURN
            article,
            total_prob,
            uncertainty,
            subjetive_prob,
            subjetive_opinion,
            dynamic_prop
        ORDER BY subjetive_prob DESC, uncertainty ASC
        """

        with self.driver.session() as session:
            result = session.run(
                query,
                name=name,
                revisor_sistema=self.REVISOR_SISTEMA,
                revisor=user,
            )
            lista_tuplas = [
                (record["article"],
                record["total_prob"],
                record["uncertainty"],
                record["subjetive_prob"],
                record["subjetive_opinion"],
                record["dynamic_prop"])
                for record in result
            ]

            return lista_tuplas

    # Operadores de fusion aplicables segun el articulo, de los que expone la
    # libreria (Report.bFusion) y assignOpinion2 deja calculados en la propiedad
    # 'fusion'. La clave en minusculas es la que usan las traducciones.
    # El articulo descarta la fusion acumulativa (CBF), porque los juristas
    # valoran la misma evidencia y sus opiniones son dependientes, y la de
    # restriccion (BCF), porque pueden emitir opiniones en conflicto.
    OPERADORES_FUSION = [("ABF", "abf"), ("WBF", "wbf"), ("CaCF", "ccf")]

    def recuperar_consenso(self, name: str, article: str) -> list[tuple]:
        """Resultado de cada operador de fusion para un articulo.

        subGraphFusionProbability recorre el subgrafo aplicando, en lugar de la
        opinion de un revisor concreto, la fusion ya calculada en cada relacion,
        y devuelve [proyeccion, belief, incertidumbre, opinion, revisores].

        La fusion solo existe cuando han opinado al menos dos revisores; con uno
        solo la propiedad 'fusion' no esta y el recorrido toma los valores por
        defecto.

        Devuelve (op_id, proyeccion, belief, incertidumbre, opinion, revisores).
        """

        print(f"\t\u2714 Consenso del articulo {article} en el atestado {name}")

        query = """
        MATCH (rootA:ns0__Report {name: $name, article: 'ns0__' + $article})
        CALL apoc.path.subgraphAll(rootA, {relationshipFilter:'<|>'})
        YIELD relationships
        UNWIND $operadores AS op
        WITH op, ontology.util.subGraphFusionProbability($article, relationships, op[0]) AS f
        RETURN op[1] AS op_id,
               f[0] AS proyeccion,
               f[1] AS belief,
               f[2] AS incertidumbre,
               f[3] AS opinion,
               f[4] AS revisores
        """

        with self.driver.session() as session:
            try:
                result = session.run(
                    query,
                    name=name,
                    article=article,
                    operadores=[list(o) for o in self.OPERADORES_FUSION],
                )
                return [
                    (record["op_id"],
                     record["proyeccion"],
                     record["belief"],
                     record["incertidumbre"],
                     record["opinion"],
                     record["revisores"])
                    for record in result
                ]
            except Exception as e:
                print(f"\u274c Error en recuperar_consenso: {e}")
                raise e

    def recuperar_relaciones(self, name: str, article: str | None, user: str) -> list[tuple]:
        """Recupera relaciones y las devuelve como una lista de tuplas."""
        
        print(f"\t✔ Recuperando relaciones del artículo: {article}")

        if article:
            query = f"""
            MATCH (rootA {{name: '{name}', article: 'ns0__{article}'}})
            CALL apoc.path.subgraphAll(rootA, {{relationshipFilter:'<|>'}})
            YIELD relationships

            // 1. Extraemos los datos y mantenemos el ID de la relación para asegurar unicidad
            UNWIND relationships AS rel
            WITH 
                startNode(rel).name AS nombre_origen,
                type(rel) AS tipo_relacion,
                endNode(rel).name AS nombre_destino,
                rel.typeReportRelation AS tipo,
                rel.ns0__referencia AS texto_referencia,
                id(rel) AS rel_id,
                ontology.util.getOPinion (rel, '{user}') as opinion
            ORDER BY nombre_origen, tipo_relacion, nombre_destino

            // 2. Agrupamos toda la lista ya ordenada
            WITH collect({{
                origen: nombre_origen, 
                rel: tipo_relacion, 
                destino: nombre_destino, 
                tipo: tipo,
                texto_referencia: texto_referencia,
                rel_id: rel_id,
                opinion: opinion
            }}) AS listaOrdenada

            // 3. Creamos una sub-lista que SOLO contiene los elementos con texto_referencia
            WITH listaOrdenada, 
                [x IN listaOrdenada WHERE x.texto_referencia IS NOT NULL] AS listaSoloConTexto

            // 4. Desenrollamos la lista completa y calculamos el índice condicionalmente
            UNWIND listaOrdenada AS fila
            RETURN 
                CASE 
                    WHEN fila.texto_referencia IS NOT NULL 
                    THEN apoc.coll.indexOf(listaSoloConTexto, fila) + 1 
                    ELSE null 
                END AS referencia,
                fila.origen AS origen,
                fila.rel AS relacion,
                fila.destino AS destino,
                fila.tipo AS tipo,
                fila.opinion AS opinion,
                fila.texto_referencia AS texto_referencia
            """
        else:
            query = f"""
            MATCH (rootA {{name: '{name}'}})
            WHERE rootA.article IS NULL
            CALL apoc.path.subgraphAll(rootA, {{relationshipFilter:'<|>'}})
            YIELD relationships

            // 1. Extraemos los datos y mantenemos el ID de la relación para asegurar unicidad
            UNWIND relationships AS rel
            WITH 
                startNode(rel).name AS nombre_origen,
                type(rel) AS tipo_relacion,
                endNode(rel).name AS nombre_destino,
                rel.typeReportRelation AS tipo,
                rel.ns0__referencia AS texto_referencia,
                id(rel) AS rel_id,
                ontology.util.getOPinion (rel, '{user}') as opinion
            ORDER BY nombre_origen, tipo_relacion, nombre_destino

            // 2. Agrupamos toda la lista ya ordenada
            WITH collect({{
                origen: nombre_origen, 
                rel: tipo_relacion, 
                destino: nombre_destino, 
                tipo: tipo,
                texto_referencia: texto_referencia,
                rel_id: rel_id,
                opinion: opinion
            }}) AS listaOrdenada

            // 3. Creamos una sub-lista que SOLO contiene los elementos con texto_referencia
            WITH listaOrdenada, 
                [x IN listaOrdenada WHERE x.texto_referencia IS NOT NULL] AS listaSoloConTexto

            // 4. Desenrollamos la lista completa y calculamos el índice condicionalmente
            UNWIND listaOrdenada AS fila
            RETURN 
                CASE 
                    WHEN fila.texto_referencia IS NOT NULL 
                    THEN apoc.coll.indexOf(listaSoloConTexto, fila) + 1 
                    ELSE null 
                END AS referencia,
                fila.origen AS origen,
                fila.rel AS relacion,
                fila.destino AS destino,
                fila.tipo AS tipo,
                fila.opinion AS opinion,
                fila.texto_referencia AS texto_referencia
            """

        with self.driver.session() as session:
            print(f"\t✔ query: {query}")
            result = session.run(query)
            # Convertimos cada registro en una tupla y los metemos en una lista
            if article:
                lista_tuplas = [
                    (record["referencia"],
                    record["origen"], 
                    record["relacion"], 
                    record["destino"], 
                    record["tipo"],
                    record["texto_referencia"],
                    record["opinion"]) 
                    for record in result
                ]
            else:
                lista_tuplas = [
                    (record["referencia"],
                    record["origen"], 
                    record["relacion"], 
                    record["destino"],
                    record["tipo"],
                    record["texto_referencia"],
                    record["opinion"]) 
                    for record in result
                ]

            return lista_tuplas        

    def recuperar_nodos(self, name: str, article: str | None, user: str) -> list[tuple]:
        """Recupera nodos y las devuelve como una lista de tuplas."""    
        print(f"\t✔ Recuperando nodos del artículo: {article}")

        if article:
            query = f"""
            MATCH (rootA {{name: '{name}', article: 'ns0__{article}'}})
            CALL apoc.path.subgraphAll(rootA, {{relationshipFilter:'<|>'}})
            YIELD nodes
            UNWIND nodes AS n
            // 1. Limpiamos los prefijos de todas las etiquetas primero
            WITH n, [l IN labels(n) | replace(l, 'ns0__', '')] AS etiquetasLimpias
            // 2. Definimos la lista negra (ya sin prefijos)
            WITH n, etiquetasLimpias, 
                ['Resource', 'OffenceElement', 'OffenceThing', 'TypeOfOffence', 'OffenceActor'] AS ignorar
            // 3. Filtramos las etiquetas que están en la lista negra
            WITH n, [l IN etiquetasLimpias WHERE NOT l IN ignorar] AS etiquetasFinales
            RETURN 
                n.name AS elemento,
                apoc.text.join(etiquetasFinales, ", ") AS tipos,
                apoc.text.join([k IN keys(n) WHERE k <> 'name' | 
                    replace(k, 'ns0__', '') + ": " + toString(n[k])
                ], " | ") AS propiedades,
                ontology.util.getNodeOpinion (n, '{user}') as opinion
            """
        else:
            query = f"""
            MATCH (rootA {{name: '{name}'}})
            WHERE rootA.article IS NULL
            CALL apoc.path.subgraphAll(rootA, {{relationshipFilter:'<|>'}})
            YIELD nodes
            UNWIND nodes AS n
            // 1. Limpiamos los prefijos de todas las etiquetas primero
            WITH n, [l IN labels(n) | replace(l, 'ns0__', '')] AS etiquetasLimpias
            // 2. Definimos la lista negra (ya sin prefijos)
            WITH n, etiquetasLimpias, 
                ['Resource', 'OffenceElement', 'OffenceThing', 'TypeOfOffence', 'OffenceActor'] AS ignorar
            // 3. Filtramos las etiquetas que están en la lista negra
            WITH n, [l IN etiquetasLimpias WHERE NOT l IN ignorar] AS etiquetasFinales
            RETURN 
                n.name AS elemento,
                apoc.text.join(etiquetasFinales, ", ") AS tipos,
                apoc.text.join([k IN keys(n) WHERE k <> 'name' | 
                    replace(k, 'ns0__', '') + ": " + toString(n[k])
                ], " | ") AS propiedades,
                ontology.util.getNodeOpinion (n, '{user}') as opinion
            """

        print(f"\t✔ query: {query}")
        with self.driver.session() as session:
            result = session.run(query)

            # Convertimos cada registro en una tupla y los metemos en una lista 
            lista_tuplas = [
                (record["elemento"], 
                record["tipos"], 
                record["propiedades"],
                record["opinion"])  
                for record in result
            ]

            return lista_tuplas  


    def salvar_opinion_relacion(self, root_name: str, origen: str, relacion: str,
                                destino: str, belief: str, uncertainty: str,
                                user: str, article: str | None = None) -> int:
        """Asigna la opinion de un revisor sobre una relacion y la propaga.

        La opinion se guarda en la propiedad 'opinion' de la relacion con el
        formato <revisor>:<belief><uncertainty>, separando revisores con '%'.
        assignOpinion2 recalcula ademas la propiedad 'fusion' (ABF, WBF, CBF y
        CaCF) en cuanto hay mas de un revisor.

        article=None: la relacion pertenece al grafo base, de modo que la
        opinion se propaga a todas sus replicas, incluido el propio grafo base.
        article='Article241_4': la relacion solo existe en el subgrafo de ese
        articulo, como ocurre con las relaciones 'created' por el razonador, y
        la opinion se aplica unicamente alli.

        Devuelve el numero de relaciones actualizadas.
        """
        query = f"""
        MATCH (root:{label_root_class} {{name: $root_name}})
        WHERE $article IS NULL OR root.article = 'ns0__' + $article
        CALL apoc.path.subgraphAll(root, {{relationshipFilter: '<|>'}})
        YIELD relationships
        UNWIND relationships AS rel
        WITH DISTINCT rel
        WHERE (type(rel) = $relacion OR type(rel) = 'ns0__' + $relacion)
          AND startNode(rel).name = $origen
          AND endNode(rel).name = $destino
        CALL ontology.util.assignOpinion2(rel, $revisor, $belief, $uncertainty)
        YIELD relations
        RETURN count(relations) AS actualizadas
        """

        print(f"\t\u2714 Opinion de {user} sobre {origen}-{relacion}-{destino}"
              f" (articulo: {article or 'todos'})")

        with self.driver.session() as session:
            try:
                result = session.run(
                    query,
                    root_name=root_name,
                    article=article,
                    relacion=relacion.replace('ns0__', ''),
                    origen=origen,
                    destino=destino,
                    revisor=user,
                    belief=belief,
                    uncertainty=uncertainty,
                )
                record = result.single()
                actualizadas = record["actualizadas"] if record else 0
                print(f"\t\u2714 Relaciones actualizadas: {actualizadas}")
                return actualizadas
            except Exception as e:
                print(f"\u274c Error en salvar_opinion_relacion: {e}")
                raise e

    def salvar_opinion_nodo(self, root_name: str, nodo: str, belief: str,
                            uncertainty: str, user: str,
                            article: str | None = None) -> int:
        """Asigna la opinion de un revisor sobre un nodo y la propaga.

        Mismo criterio de propagacion que salvar_opinion_relacion. Conviene
        saber que assignOpinionNode2 no calcula la fusion entre revisores, al
        contrario que su equivalente para relaciones.

        Devuelve el numero de nodos actualizados.
        """
        query = f"""
        MATCH (root:{label_root_class} {{name: $root_name}})
        WHERE $article IS NULL OR root.article = 'ns0__' + $article
        CALL apoc.path.subgraphAll(root, {{relationshipFilter: '<|>'}})
        YIELD nodes
        UNWIND nodes AS n
        WITH DISTINCT n
        WHERE n.name = $nodo
        CALL ontology.util.assignOpinionNode2(n, $revisor, $belief, $uncertainty)
        YIELD nodes AS actualizados
        RETURN count(actualizados) AS actualizados
        """

        print(f"\t\u2714 Opinion de {user} sobre el nodo {nodo}"
              f" (articulo: {article or 'todos'})")

        with self.driver.session() as session:
            try:
                result = session.run(
                    query,
                    root_name=root_name,
                    article=article,
                    nodo=nodo,
                    revisor=user,
                    belief=belief,
                    uncertainty=uncertainty,
                )
                record = result.single()
                actualizados = record["actualizados"] if record else 0
                print(f"\t\u2714 Nodos actualizados: {actualizados}")
                return actualizados
            except Exception as e:
                print(f"\u274c Error en salvar_opinion_nodo: {e}")
                raise e


# Instancia única para ser importada
neo4j_client = Neo4jManager()