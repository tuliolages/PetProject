# Importação da planilha do tutor → FHIR

Origem: a planilha que o tutor usa hoje (pets são gatos). Este documento define o mapeamento coluna → recurso FHIR do importador da Fase 1.

Exemplo sintético: [`../fixtures/planilha-exemplo.csv`](../fixtures/planilha-exemplo.csv).

## Mapeamento

| Coluna | Recurso / elemento FHIR | Notas |
|--------|-------------------------|-------|
| Nome | `Patient.name.text` | |
| Nascimento | `Patient.birthDate` | O FHIR aceita data parcial (`2019`, `2019-03`) quando o tutor não sabe o dia |
| Idade (anos), Meses | **não importar** | São derivados do nascimento. Se o nascimento estiver vazio, usá-los para estimar um `birthDate` parcial e marcar como estimado (extensão `data-absent-reason`/nota) |
| Sexo | `Patient.gender` + extensão `patient-animal.genderStatus` | A castração (`genderStatus`: neutered/intact) **não está na planilha**: vale adicionar a coluna |
| Pelagem | extensão própria `coat-color` | Não existe no core. É candidata a entrar no IG do projeto |
| Antirrábica | `Immunization` | `vaccineCode` = rabies, `occurrenceDateTime` = data, `primarySource=false`, `reportOrigin` = owner |
| V4 | `Immunization` | Vacina felina quádrupla (panleucopenia, rinotraqueíte, calicivirose, clamidiose) |
| Vacina Felv | `Immunization` | |
| Vermicida | `MedicationStatement` (relato do tutor) | Produto e dose desconhecidos: só a data, com categoria antiparasitário interno |
| Anti-pulgas | `MedicationStatement` | Idem, ectoparasiticida |
| Teste Fiv-Felv mais recente | `DiagnosticReport.effectiveDateTime` | Agrupa os dois resultados abaixo |
| FIV | `Observation` (resultado do teste FIV) | Na planilha é **booleano**: verdadeiro → `positivo`, falso → `negativo`, vazio → nenhuma Observation. O sistema usa o ValueSet de resultados (ver catálogo), não booleano |
| Felv | `Observation` (resultado do teste FeLV) | Idem |
| Peso em kg | `Observation` peso corporal (LOINC 29463-7), `valueQuantity` em kg | A planilha só guarda o **último** peso. Sem data, usar a data da importação e anotar isso |

Todos os recursos importados recebem:
- `meta.tag` `source = imported`, que nunca aparece como "verificado por vet".
- `Provenance` com `agent` = tutor que importou, `activity` = import e referência ao arquivo de origem (por hash, não pelo conteúdo).

## O que a planilha revela sobre o produto

1. **O protocolo de vacina depende da espécie.** Gatos usam V3/V4/V5 e FeLV. Cães usam V8/V10, gripe, giárdia e leishmaniose. É preciso um **catálogo de vacinas por espécie**, como CodeSystem aberto do projeto.
2. **A planilha guarda "o último", não o histórico.** Uma coluna por vacina guarda só uma data. O sistema deve guardar *cada* dose, e daí sai o ganho imediato: histórico de peso e de doses.
3. **Próxima dose.** O tutor provavelmente calcula de cabeça quando vence a próxima. Isso vira `ImmunizationRecommendation` e um lembrete.
4. **Testes com resultado + data** (FIV/FeLV) são o primeiro caso de exame laboratorial do modelo.

## Requisitos do importador

- **Modo dry-run (padrão):** mostra o que seria criado, linha a linha, com avisos (data inválida, valor desconhecido), sem gravar nada.
- **Idempotente:** reimportar o mesmo arquivo não duplica nada. A chave é `(tutor, nome do pet, nascimento)` + hash da linha.
- **Mapeamento de colunas editável na UI**, porque a planilha de outro tutor vai ter colunas diferentes.
- **Os logs do importador contêm só IDs e números de linha**, nunca valores das células.

## Respostas
- As células de vacina contêm **data** (a da aplicação mais recente).
- FIV/Felv são **booleanos** (assumido: verdadeiro = positivo). O dry-run deve mostrar essa interpretação para o tutor confirmar.
- A planilha é só o caso dos gatos. O catálogo geral está em [`catalogo-cuidados-preventivos.md`](catalogo-cuidados-preventivos.md), e o importador mapeia colunas para itens desse catálogo (a coluna "V4" vira o item "V4", por exemplo).
