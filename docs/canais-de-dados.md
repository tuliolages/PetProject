# Canais de entrada e saída de dados (alternativas à "ficha")

Objetivo: o dado do pet tem que **entrar** no sistema e **sair** dele por quantos caminhos forem práticos, sem que ninguém precise redigitar. Todo canal grava a origem (ver `discovery.md` §6): `owner-reported`, `clinician`, `imported`, `extracted-from-document`, `device`.

Legenda de prioridade: **F1** = Fase 1 (ficha do tutor), **F2** = Fase 2 (acesso do vet), **F3+** = depois.

## 1. Entrada

| Canal | Como funciona | Origem registrada | Prior. |
|-------|---------------|-------------------|--------|
| **Planilha CSV / Google Sheets** | Importador com mapeamento de colunas, simulação antes de gravar e reimportação sem duplicar ([importacao-planilha.md](importacao-planilha.md)) | imported | F1 |
| **Foto da carteirinha de vacina em papel** | O tutor fotografa e o OCR/LLM extrai as doses. **Os selos de vacina colados na carteirinha trazem produto, fabricante, lote e validade**, então o resultado é melhor que de texto manuscrito. Sempre há uma tela de revisão antes de salvar. | extracted-from-document (não verificado) | F1 |
| **Upload de cópia de prontuário** (PDF de outra clínica) | O tutor pede a cópia (Res. CFMV 1.653/2025) e anexa. O PDF fica como `DocumentReference`. A extração estruturada é opcional e revisada. | extracted-from-document | F2 |
| **E-mail de entrada por pet** | Endereço único e revogável (ex.: `thor-x7k2@entrada.<dominio>`) para a clínica ou o laboratório mandar laudo, receita ou PDF. Cai numa **caixa de pendências** que o tutor aprova. | imported (remetente registrado) | F2 |
| **Formulário pré-consulta (anamnese)** | `Questionnaire` FHIR (padrão SDC) que o tutor preenche antes da consulta: queixa, sintomas em casa, alimentação, remédios em uso. É o "kill the clipboard" do lado do tutor. | owner-reported | F2 |
| **"Vet convidado" sem conta** | O tutor gera um link de registro de uso único. O vet sem conta preenche vacina ou atendimento informando o CRMV. O registro fica com o selo "vet não verificado" até o CRMV ser confirmado. | clinician (não verificado) | F2 |
| **Leitura de QR de outro sistema** | Se outra plataforma (ou outra instância nossa) exibir um SMART Health Link, nós o importamos | imported | F3 |
| **Laboratórios** | FHIR ou HL7 v2 (ORU) quando o laboratório tiver API. Senão, e-mail de entrada. Os grandes laboratórios veterinários têm portais e APIs próprios [verificar quais no BR]. | imported | F3 |
| **Imagem (raio-x, ultrassom, tomografia)** | **DICOM já tem campos veterinários**: espécie, raça, pessoa responsável. Guardamos referência ao estudo (`ImagingStudy`) e o laudo (`DiagnosticReport`). Um servidor PACS separado (ex.: Orthanc, open source) vira um subsistema. | imported | F3 |
| **Dispositivos** | Balança inteligente, comedouro automático, coleira de atividade/GPS → `Observation` (peso, ingestão, atividade). Por API de cada fabricante. | device | F3+ |
| **Integração com sistemas de clínica** | Conector por sistema (API, exportação agendada ou RPA como último recurso). É caro, então só para os sistemas dominantes. | imported | F3+ |

## 2. Saída e compartilhamento

| Canal | Para quê | Formato | Prior. |
|-------|----------|---------|--------|
| **Exportação completa** | Portabilidade e backup do tutor | Bundle FHIR (JSON) + **PDF legível** | F1 |
| **Agenda de lembretes (iCal)** | O tutor assina no Google Calendar ou Apple Calendar e vê vacinas e vermífugos vencendo | `.ics` por link privado e revogável | F1 |
| **QR de check-in (SMART Health Link)** | O tutor mostra na recepção de uma clínica nova e ela recebe o histórico | SHL → bundle "resumo do pet" | F2 |
| **QR de emergência / pet perdido** | QR que o tutor gera para pôr **na coleira/plaquinha** (ou mostrar no celular). Mostra o resumo mínimo (alergias, medicação contínua, condições crônicas) e um **contato com o tutor via intermediário**, sem expor telefone nem endereço | SHL de escopo mínimo + página pública | F2 |
| **Carteira de vacina verificável** | Hotel, creche, viagem e adestrador conferem a antirrábica sem ligar para a clínica | SMART Health Card (assinado) | F2/F3 |
| **Carteira no celular** | Cartão no Apple Wallet / Google Wallet com foto, microchip, vacinas em dia e o QR | Wallet pass | F3 |
| **Documentos de viagem** | Pré-preenchimento do CVI (MAPA) e da documentação exigida pelo país de destino, que em geral exige **microchip ISO + antirrábica + sorologia** | PDF/campos para copiar [verificar formulários] | F3+ |
| **API FHIR + SMART** | Outros sistemas leem e escrevem com consentimento | FHIR R4 REST | F3 |
| **Pesquisa** | Só com opt-in. Dados agregados ou anonimizados, nunca dados do tutor | Exportação anonimizada | F3+ |

## 3. Microchip: ajuda, mas não é solução

**O que o chip é:** um transponder passivo que guarda **só um número** de 15 dígitos (ISO 11784/11785). Não guarda dado clínico e não dá para gravar nada nele.

**Para que serve no nosso sistema:**
1. **Identificador global do pet.** Entra em `Patient.identifier` (system ISO 11784). É a melhor chave para **reconhecer o mesmo animal em clínicas diferentes**. Sem chip, o vínculo depende da confirmação do tutor.
2. **Busca de emergência / pet achado.** O vet ou abrigo lê o chip, digita o número e o sistema responde **só** "este pet está registrado aqui". Opcionalmente o sistema avisa o tutor ou mostra o resumo de emergência, se o tutor autorizou. É o mesmo desenho da [AAHA Universal Microchip Lookup](https://www.aaha.org/your-pet/microchip-registry/) (EUA): ela **não retorna dados do dono**, só indica qual registro tem o chip.
   - Proteção: limite de requisições, nenhuma informação pessoal na resposta e `AuditEvent` em toda consulta, para que o número não vire um meio de descobrir quem é o dono.
3. **Integração com o SinPatinhas** (cadastro nacional do governo federal, lançado em abril/2025). É gratuito e voluntário, emite um "RG Animal" com número único e QR, e **aceita o número do microchip**. Ações: guardar o número do RG Animal como mais um `identifier`, e no futuro consultar ou sincronizar se houver API [verificar]. A lei também prevê o dever de informar venda, doação ou óbito, o que conversa com nossos fluxos de transferência de tutela.
4. **Validação de formato.** Checar se o número tem 15 dígitos e se o prefixo é de país (076 = Brasil) ou de fabricante. Os chips com prefixo 900 podem não ser rastreáveis até um fabricante.

**O que não resolve:** pet sem chip (a maioria, no Brasil) e confiança no dado. O chip identifica o animal, não diz quem registrou o quê.

## 4. Outras ideias

### Aceitas (2026-11-18)

| Ideia | Fase | Esboço |
|-------|------|--------|
| **Diário de sintomas com registro em 1 toque** | F1 (registro) / F2 (o vet vê) | Botões rápidos (vomitou, não comeu, diarreia, tosse, xixi fora…) + nota/foto opcional → `Observation` com origem tutor e horário. Na Fase 2 o vet vê agregado ("3 vômitos nos últimos 10 dias") antes da consulta. A lista de sintomas é por espécie e fica no catálogo. |
| **Linha do tempo de fotos e peso** | F1 | Foto + peso (`Observation` peso corporal, LOINC 29463-7) num lembrete mensal opcional. Gráfico de peso. Escore corporal (1–9) opcional, registrado pelo tutor e depois confirmável pelo vet. Fotos ficam no storage do Medplum (`Binary`), nunca em serviço externo sem controle de acesso. |
| **"Quem tem acesso ao meu pet agora" + revogação em 1 clique** | F2 (**requisito de lançamento** do acesso de vet) | Lista dos `Consent` ativos (vet/clínica, escopo, validade) + últimos acessos (`AuditEvent`). Revogar cancela o consentimento e corta o acesso no servidor na hora (critério 3 do ADR 0001). |
| **Repasse do histórico de ONG para adotante** | F3 | A ONG é a tutora inicial (`RelatedPerson` vinculado à `Organization`). A transferência leva o histórico inteiro, a ONG pode manter acesso só-leitura temporário (acompanhamento pós-adoção) e o adotante confirma. Gera `Provenance` da transferência. Liga-se ao dever de informar doação do SinPatinhas. |
| **QR/NFC na coleira ou plaquinha** | F2 (junto com o QR de emergência) | O tutor gera o QR (ou grava uma tag NFC) e imprime ou coloca numa plaquinha de qualquer fornecedor. O projeto **não vende** plaquinha. **Indireção obrigatória:** o QR guarda só uma URL curta e fixa (`/p/<id-curto>`), que o servidor resolve para o conteúdo atual. Assim o tutor muda o que é exibido ou revoga o acesso **sem trocar a plaquinha**. Quem escaneia vê só o que o tutor autorizou: nome do pet, "estou perdido, avise meu tutor" (contato via intermediário), alergias e medicação contínua. Nada de endereço, telefone ou histórico completo. Para o vet ou plantão acessar mais, é preciso login + consentimento. O ID curto é aleatório (não sequencial) e a consulta tem limite de requisições e gera `AuditEvent`, para ninguém conseguir varrer os IDs. O tutor recebe aviso de que a plaquinha foi escaneada, com localização aproximada opcional se quem escaneou permitir. |

### Para avaliar depois
- **Resumo para o vet gerado no check-in:** destaques dos últimos 12 meses, sempre com link para o dado original e a origem. Um LLM *pode* ajudar, mas **nunca sem mostrar a fonte de cada afirmação**.
- **Identificação biométrica** (focinho de cão) existe em pesquisa e em apps. É especulativo e fica fora do escopo por enquanto.

## Fontes
- [SinPatinhas (O Povo)](https://www.opovo.com.br/noticias/brasil/2025/04/17/saiba-como-funciona-o-sinpatinhas-novo-rg-animal-para-caes-e-gatos.html) · [Diário do Nordeste](https://diariodonordeste.verdesmares.com.br/estilo-de-vida/pets/sinpatinhas-5-pontos-para-entender-como-funciona-o-cadastro-para-pets-lancado-pelo-governo-federal-1.3642002)
- [AAHA Microchip Lookup](https://www.aaha.org/your-pet/microchip-registry/) · [mChip](https://www.mchip.org/learn/how-to-look-up-a-pet-microchip-number)
- [kill-the-clipboard](https://vintasoftware.github.io/kill-the-clipboard/latest) · [CMS Kill the Clipboard](https://www.cms.gov/initiatives/health-technology-ecosystem/overview/health-tech-ecosystem-categories/provider-kill-clipboard-guide)
