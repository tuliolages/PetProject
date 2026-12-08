# Discovery: prontuário e ficha do pet

> Documento vivo. Cada item marcado com **[verificar]** ainda não foi confirmado em fonte primária.
> Última atualização: 2026-11-18

## 1. Problema

- O tutor hoje guarda nome, idade, vacinas etc. numa planilha. A carteira de vacinação em papel se perde e o histórico fica espalhado por várias clínicas.
- Cada clínica tem o próprio sistema (prontuário fechado). Quando o pet troca de vet, vai a um plantão 24h ou faz exame em laboratório externo, o histórico não vai junto.
- O tutor tem informações úteis (alimentação, comportamento, sintomas em casa, remédios que deu), mas não há onde registrá-las sem misturar com o que o vet afirmou.

## 1.1 Proposta de valor (rodada 1: respostas de 2026-11-18)

**Posicionamento:** o produto deve funcionar como **ferramenta principal** do vet, mas também **importar e exportar** dados de e para sistemas existentes. A integração vai ser limitada, porque a maioria dos sistemas é proprietária e quase sem API.

**Valor central: um histórico longitudinal centrado no pet, controlado pelo tutor.**
Hoje o cadastro pertence à clínica. Duas clínicas que usam o mesmo sistema (por exemplo SimplesVet) criam dois cadastros distintos do mesmo animal, e uma não enxerga a outra, nem com a permissão do tutor. Aqui o pet tem **uma identidade global** e cada clínica é só um *contexto de acesso* sobre ela, liberado ou negado pelo tutor.

**Valor secundário:** os dados autorizados pelo tutor (opt-in explícito) viram base para estudos e epidemiologia.

### Testando a proposta (perguntas difíceis)

| Pergunta | Resposta atual / hipótese | Como validar |
|----------|---------------------------|--------------|
| Por que uma clínica abriria o histórico para outra (concorrente)? | Ela não precisa abrir. **Quem leva o dado é o tutor.** A clínica só precisa *receber* histórico, e receber é sempre bom para ela. | Entrevistas com vets: "o que você faz hoje quando chega um paciente com histórico em outro lugar?" |
| E se a clínica usa um sistema fechado e nunca integrar? | A **Res. CFMV 1.653/2025 garante ao tutor cópia do prontuário** (até 5 dias úteis) [verificar]. O tutor pede a cópia e faz upload (PDF/imagem). Essa é a "integração de último recurso", que funciona com qualquer sistema. Depois vem a extração estruturada (OCR/LLM) com revisão humana. | Pedir uma cópia real a uma clínica e ver o formato |
| Por que o vet registraria aqui *além* do sistema dele? | Ele não deveria. Ou usa como principal, ou o dado entra por importação/upload. Registrar em dobro mata a adoção. | Medir na fase 2 com a clínica parceira |
| Como saber que o "Thor" da clínica A é o "Thor" da clínica B? | O pet tem ID global, e os IDs locais de cada clínica viram `Patient.identifier` com `system` próprio. O vínculo é **confirmado pelo tutor**, nunca inferido automaticamente. O microchip ajuda quando existe. | Spike de modelo |
| Quem paga a conta (hospedagem, manutenção)? | Em aberto. Opções: doação/fundação, instância hospedada paga para clínicas, ou só auto-hospedagem. | Discovery |
| Pesquisa com dados: o que impede abuso? | Opt-in granular por pet e revogável, exportação só anonimizada/agregada e dados do tutor nunca incluídos. | Levar ao responsável de compliance |

## 2. Requisitos iniciais (do pedido original) e como entendemos cada um

| # | Requisito | Interpretação / desdobramentos |
|---|-----------|--------------------------------|
| R1 | Tutor gerencia seus pets | Cadastro (nome, espécie, raça, nascimento, sexo, castração, microchip, foto), vacinas, vermífugos, peso, alergias, medicamentos, anexos. **Importar a planilha atual** (CSV) faz parte do MVP. |
| R2 | Vet acessa e atualiza o pet e vê o histórico | Linha do tempo clínica (consultas, diagnósticos, prescrições, exames, vacinas aplicadas). O acesso depende de consentimento do tutor (R5). |
| R3 | Usar protocolos existentes / FHIR | FHIR R4 como modelo canônico e API (seção 5). |
| R4 | Deixar claro o que veio do tutor e o que veio do vet | Proveniência por recurso, verificação pelo vet e UI que diferencia as origens (seção 6). |
| R5 | Autenticação | OIDC + SMART on FHIR, verificação do vet (CRMV) e MFA para profissionais (seção 7). |
| R6 | Itens que o discovery deve responder | Seção 10. |
| R7 | Subsistemas futuros | Seção 9. |
| R8 | Open source | Seção 8. |

### Requisitos que provavelmente faltam (candidatos)

- **Vários tutores por pet** (família, cuidador, pet sitter), com papéis diferentes: dono, coautor, só leitura.
- **Transferência de tutela** (adoção, venda, ONG → adotante) e **óbito**. O histórico segue o pet.
- **Acesso de emergência.** Um QR code na coleira ou um link temporário mostra ao plantão alergias, medicação contínua e condições crônicas.
- **Lembretes** de vacina, vermífugo, antipulgas e retorno.
- **Exportação/portabilidade.** O tutor baixa tudo (bundle FHIR + PDF legível). A Res. CFMV 1.653/2025 trata de cópia do prontuário ao responsável em até 5 dias úteis [verificar].
- **Comprovante de vacina verificável**, principalmente da antirrábica, que é exigida em viagens, hotéis e creches.
- **Auditoria** de quem leu e quem alterou o quê.
- **Offline / conexão ruim** na clínica e em atendimento domiciliar.
- **Animais não-pet** (equinos, produção). Provavelmente fora do escopo agora, mas o modelo não deveria impedir.

## 3. Panorama: o que já existe

### Sistemas de gestão veterinária (PMS) open source
| Projeto | Observação |
|---------|------------|
| [OpenVPMS](https://openvpms.org) | O mais maduro. Java, foco em gestão de clínica e origem australiana. É centrado na clínica, não no tutor. |
| [openvpm](https://github.com/evangauer/openvpm) | Projeto recente que se posiciona como alternativa moderna ao OpenVPMS (SOAP notes, lista de problemas). Maturidade desconhecida. |
| [Ababu](https://github.com/oldauntie/ababu) | PHP/MariaDB, orientado a problemas. Pequeno. |
| [OpenVetMed](https://sourceforge.net/projects/openvetmed/) / GnuVet | Antigos, aparentemente parados. |

**Leitura:** nenhum deles é **centrado no tutor**, nenhum usa FHIR nativamente e nenhum tem o compartilhamento entre clínicas como objetivo. São PMS (agenda, estoque, faturamento), e isso nós *não* queremos ser.

### Apps comerciais (Brasil)
- **Carteirinhas digitais para tutor:** Flockr, Au-miau e outros. Têm vacinas, peso e lembretes, às vezes com compartilhamento. São fechados, e o dado não tem validade clínica nem proveniência.
- **Prontuário para clínica:** Prontuário Vet Smart (Petlove), SimplesVet e outros. São fechados e centrados na clínica.
- Há vários TCCs acadêmicos com a ideia "carteira digital com visão tutor + vet" (UNIPAMPA, IFMG, UFCG). Isso confirma a dor, mas nada virou padrão.

### FHIR para animais
- O FHIR R4 representa animais como `Patient` com a extensão [`patient-animal`](http://hl7.org/fhir/StructureDefinition/patient-animal) (espécie, raça e status reprodutivo).
- **Não existe um Implementation Guide (IG) veterinário oficial da HL7.** Há perfis de animal em IGs de laboratório (HL7 UV Lab, HL7 Europe Lab/Base, HL7 CZ Imaging), pensados para laudos.
- **No Brasil:** a UFG (Fábrica de Software/CGIS) tem um [perfil "Animal não humano"](https://fhir.fabrica.inf.ufg.br/ig/site/StructureDefinition-animal-definitions.html) (R4, v0.0.3, ci-build), com responsável modelado como `contact` e identificador do MAPA. Vale contatar os autores.
- **Oportunidade:** publicar um IG aberto "Pet / Companion Animal" pode ser uma das contribuições mais valiosas do projeto, independentemente do app.

### Terminologias
| Terminologia | Uso | Licença |
|--------------|-----|---------|
| SNOMED CT + **VetSCT** (extensão veterinária, Virginia Tech) | Diagnósticos, procedimentos, espécies e raças | Exige licença SNOMED. O Brasil é membro? Afiliado precisa de licença? [verificar] |
| **VeNom** (RVC/VeNom Coding Group) | Lista prática de diagnósticos usada por PMS e pelo VetCompass | Proprietária, uso mediante acordo |
| LOINC | Exames laboratoriais | Gratuita com termo de uso |
| ISO 11784/11785 | Microchip | Padrão de identificação |

Para o MVP, começamos com **CodeSystems próprios e abertos** para o que for simples (espécie, tipo de vacina) e um **mapeamento** para VetSCT/VeNom quando o licenciamento estiver resolvido. O dado nunca deve depender de terminologia licenciada para ser legível (sempre com `text`/`display`).

### Plataformas FHIR open source (candidatas a base)
| Opção | Prós | Contras |
|-------|------|---------|
| **[Medplum](https://medplum.com/open-source)** (Apache-2.0, TypeScript) | Servidor FHIR, auth (OAuth/OIDC/SMART), AccessPolicy, componentes React, subscriptions. Muito pronto. | Feito para humanos (UI e terminologias). Alguns recursos só existem na versão hospedada [verificar]. |
| **HAPI FHIR** (Apache-2.0, Java) | Referência de mercado, muito estável | Só servidor. Auth, UI e regras de acesso ficam por nossa conta. |
| **Modelo próprio + fachada FHIR** | Liberdade total no domínio | Reimplementa versionamento, busca e conformidade. É caro e fácil de errar. |

**Decisão (2026-11-18):** Medplum é a primeira escolha. Ver [ADR 0001](adr/0001-medplum-como-plataforma-fhir.md).
**Recomendação original:** fazer um **spike de 1–2 semanas com Medplum** testando os pontos críticos (Patient animal, RelatedPerson com login, AccessPolicy por consentimento, Provenance). Se travar, cair para HAPI FHIR com auth própria (Keycloak).

### "Kill the Clipboard" / SMART Health Links e Cards: reaproveitar para pets
- **Kill the Clipboard** é uma iniciativa do CMS (EUA) para eliminar formulários em papel no check-in. O paciente mostra um **QR code** (SMART Health Link) e a recepção recebe histórico, medicamentos e alergias em FHIR estruturado ([guia CMS](https://www.cms.gov/initiatives/health-technology-ecosystem/overview/health-tech-ecosystem-categories/provider-kill-clipboard-guide)).
- **[`kill-the-clipboard`](https://vintasoftware.github.io/kill-the-clipboard/latest)** é uma lib TypeScript open source (Vinta Software) que implementa **SMART Health Cards** (credencial assinada, verificável offline) e **SMART Health Links** (link/QR protegido por passcode, que aponta para um bundle FHIR criptografado). Já existe integração com **Medplum** ([blog](https://www.vintasoftware.com/blog/medplum-smart-health-cards), [docs Medplum SHL](https://www.medplum.com/docs/intake/smart-health-links), [demo](https://gh.ali360.cloudns.ch/vintasoftware/medplum-health-card-demo)).
- **Por que serve para pets:** os dois specs carregam qualquer bundle FHIR, então um `Patient` animal funciona. Eles resolvem três problemas nossos de uma vez:
  1. **Check-in em clínica nova:** o tutor mostra o QR e a clínica recebe o histórico. Isso é o valor central da seção 1.1, inclusive para clínicas sem integração (basta um leitor de QR/navegador).
  2. **Resumo de emergência** na coleira: SHL com escopo mínimo, expiração e passcode opcional.
  3. **Carteira de vacina verificável** (antirrábica): SMART Health Card assinado pela clínica ou vet.
- **Pontos de atenção:**
  - Os perfis de conteúdo desses specs (IPS, cartão de vacina) foram pensados para humanos. Precisamos de um **perfil "resumo do pet"** e de um tipo de credencial próprio no nosso IG.
  - A chave de assinatura fica **só no backend**.
  - Quem assina o cartão de vacina? A instância (com o vet como `performer`) ou o vet/clínica com chave própria? Isso afeta a confiança e entra nas perguntas de compliance (seção 10, item 12).

### Canais de entrada/saída e microchip
Ver [`canais-de-dados.md`](canais-de-dados.md): foto da carteirinha, e-mail de entrada, "vet convidado", iCal, QR de emergência, wallet, DICOM, microchip e SinPatinhas.

## 4. Atores

| Ator | Recurso FHIR | Pode |
|------|--------------|------|
| Tutor (dono principal) | `RelatedPerson` (+ conta de usuário) | Gerenciar pets, registrar dados "do tutor", conceder e revogar acesso, transferir tutela |
| Cotutor / cuidador | `RelatedPerson` | Conforme o papel concedido |
| Médico-veterinário | `Practitioner` + `PractitionerRole` | Ler o que foi consentido, registrar dados clínicos, verificar dados do tutor |
| Clínica / hospital / laboratório | `Organization` | Contexto institucional do acesso, com vários vets |
| Sistema externo (PMS, lab) | Client SMART/OAuth | Ler e escrever via API dentro do consentimento |
| Socorrista de emergência | Sem conta (link temporário) | Ver só o resumo de emergência |

## 5. Modelo de dados (rascunho FHIR R4)

| Conceito | Recurso | Nota |
|----------|---------|------|
| Pet | `Patient` + extensão `patient-animal` | Microchip em `identifier`. Óbito em `deceased[x]`. |
| Tutor ↔ pet | `RelatedPerson` (relationship = owner/guardian) | Permite que o tutor seja **autor** de recursos |
| Vacina | `Immunization` | **`primarySource=false` + `reportOrigin`** quando informada pelo tutor. `true` quando o vet aplicou. É exatamente o R4 nativo. |
| Alergia | `AllergyIntolerance` | `verificationStatus` unconfirmed → confirmed. `asserter` = tutor ou vet. |
| Condição / diagnóstico | `Condition` | Mesmo padrão de `verificationStatus` |
| Peso, sinais | `Observation` | `performer` define a origem |
| Medicamento em uso / prescrição | `MedicationStatement` (relato) / `MedicationRequest` (prescrição vet) | A separação nativa já distingue relato de prescrição |
| Consulta | `Encounter` + `Composition`/notas | |
| Exame / laudo | `DiagnosticReport` + `DocumentReference` | Anexos (PDF, imagem) |
| Consentimento de acesso | `Consent` | Escopo, prazo, quem pode acessar |
| Origem / auditoria | `Provenance` + `AuditEvent` | Seção 6 |

## 6. Proveniência e "quem disse o quê" (R4)

Este é o diferencial do projeto e deve ser desenhado antes de tudo.

1. **Todo recurso tem um autor** (`recorder`/`asserter`/`performer`, conforme o recurso) e um `Provenance` com `agent.who` (RelatedPerson ou Practitioner) e `agent.onBehalfOf` (Organization).
2. **Rótulo de origem** em `meta.tag`, para filtrar e exibir de forma barata: `source = owner-reported | clinician | device | imported`.
3. **Verificação pelo vet.** O vet pode "confirmar" um dado do tutor. Isso cria um `Provenance` com `activity = verify` e muda o `verificationStatus`. O dado original do tutor é preservado.
4. **Imutabilidade clínica.** Recursos de autoria do vet não são editáveis pelo tutor. A correção feita pelo próprio vet vira uma nova versão (histórico FHIR `_history`) ou `entered-in-error`. Isso está alinhado com a natureza de documento do prontuário (Res. CFMV 1.321/2020) [verificar redação exata].
5. **Discordância.** O tutor não edita o dado do vet, mas pode **anotar** ("discordo / informação desatualizada") num recurso separado ligado ao original.
6. **UI:** um selo visual consistente (por exemplo, 🏠 tutor / 🩺 vet / ✅ verificado por vet) em todas as telas, inclusive em exportações e PDFs.

## 7. Autenticação, autorização e privacidade

- **Identidade:** OIDC (o auth do Medplum ou o Keycloak). Login social e passkeys para o tutor. **MFA obrigatório** para vets.
- **Verificação de vet:** o número CRMV/UF é conferido contra a consulta pública do CFMV/CRMVs [verificar se há API ou só consulta manual]. Até a verificação, a conta de vet funciona como "não verificada" e seus registros recebem um selo diferente.
- **Autorização:** escopos **SMART on FHIR** (`patient/*.read` etc.) + `Consent` do tutor. Por padrão nada é compartilhado (menor privilégio).
- **Formas de conceder acesso:** convite por e-mail/CRMV, QR code exibido na consulta (acesso temporário, por exemplo 24h ou 30 dias) e vínculo permanente com "vet de confiança".
- **Acesso de emergência:** link ou QR com token de escopo mínimo (resumo), que expira e gera registro em `AuditEvent`. Inspiração: *SMART Health Links*.
- **Auditoria:** todo acesso de leitura de dados clínicos gera `AuditEvent`, e o tutor pode ver "quem acessou a ficha do meu pet".
- **Logs:** nunca registrar conteúdo clínico nem dados pessoais do tutor em logs de aplicação. Usar só IDs opacos.

### Sobre PHI / regulação
- **HIPAA "PHI" cobre saúde de pessoas.** Prontuário animal, em geral, *não* é PHI. Mas o **tutor é pessoa**: nome, CPF, endereço, telefone e dados de pagamento são **dados pessoais sob a LGPD**, e é isso que precisa da proteção mais forte. Tratar tudo com o rigor de dado sensível é uma escolha conservadora e barata de manter.
- No Brasil também entram as normas do CFMV sobre documentos e prontuário (guarda mínima de 5 anos citada nas resoluções 1.071/2015 e 1.275/2019 [verificar a vigente]), sobre cópia ao responsável (1.653/2025) e sobre telemedicina (1.465/2022).
- **Questão em aberto para o responsável de compliance/jurídico:** quem é o *controlador* LGPD quando há instâncias auto-hospedadas? E qual é o papel da clínica que lê a ficha?

## 8. Open source

- **Código da aplicação:** recomendo **AGPL-3.0**. Garante que quem hospedar um fork como serviço publique as modificações, o que combina com "quero que tudo se exploda". A alternativa Apache-2.0 maximiza adoção comercial, inclusive fechada.
- **Perfis FHIR (IG), CodeSystems e documentação:** **CC0 / CC-BY-4.0**, para que qualquer sistema, inclusive comercial, adote o padrão sem atrito. O padrão se espalhar vale mais que o app.
- Medplum e HAPI são Apache-2.0, ou seja, compatíveis com AGPL.
- Atenção: open source **não** resolve licença de terminologia (SNOMED/VeNom). Os códigos licenciados não podem ir embutidos no repositório.
- Itens de governança: CONTRIBUTING, Código de Conduta, SECURITY.md (canal de divulgação responsável) e DCO.

## 9. Subsistemas / sistemas futuros (candidatos)

> Limite entre o núcleo (prontuário) e a gestão de clínica (agenda, vendas, estoque), além do fluxo de exames: ver [`limites-do-sistema.md`](limites-do-sistema.md). Resumo: **o que pertence ao pet fica no núcleo, o que pertence à clínica é outro sistema** (o PMS), integrado por API.

| Subsistema | Observação |
|------------|------------|
| Lembretes e agenda de cuidados | Baseado em `ImmunizationRecommendation` / `CarePlan` |
| Carteira de vacina verificável | SMART Health Cards via `kill-the-clipboard`. Avaliar se a validade legal exige ICP-Brasil |
| Check-in por QR (SMART Health Links) | `kill-the-clipboard` + Medplum. Candidato a subir para a Fase 2 |
| Integração com laboratórios | Recebimento de `DiagnosticReport` via API |
| Conector para PMS de clínicas | Sincroniza com sistemas existentes. É a peça que viabiliza adoção. |
| Telemedicina veterinária | Res. CFMV 1.465/2022 |
| Registro nacional / microchip | Integração com o cadastro nacional de animais domésticos (SinPatinhas, MMA) [verificar API] |
| ONGs e adoção | Transferência de tutela com histórico |
| Planos de saúde / seguros pet | Compartilhamento consentido |
| Dados anonimizados para pesquisa/epidemiologia | Modelo VetCompass, com opt-in explícito |
| App mobile / offline | |

## 10. Perguntas de discovery

**Produto e usuários**
1. Público inicial: só o tutor (substituir a planilha) ou tutor + vets desde o início? *(Sugestão: começar pelo tutor e trazer 1–3 vets parceiros como design partners.)*
2. ~~Quais campos a planilha atual tem?~~ **Respondida.** Ver [`importacao-planilha.md`](importacao-planilha.md).
3. Quais espécies entram no MVP? Cão e gato apenas? *(A planilha atual é de gatos.)*
4. ~~Ferramenta principal ou complemento?~~ **Respondida:** as duas coisas (seção 1.1).
5. ~~Que valor o vet tira?~~ **Hipótese inicial:** histórico longitudinal entre clínicas (seção 1.1). Validar em entrevistas.
6. Quem são os primeiros vets/clínicas para entrevistar?
6a. Que formato tem a cópia de prontuário que as clínicas entregam hoje (PDF gerado pelo sistema, impresso, e-mail)?
6b. Quais PMS são mais usados no Brasil, e quais têm API ou exportação? (SimplesVet, Vet Smart etc.) [verificar]

**Técnica**
7. Medplum vs HAPI: resultado do spike.
8. FHIR R4 ou R5? *(R4 tem mais ecossistema. R5 mudou pouco para este caso.)*
9. Hospedagem: instância central mantida pelo projeto, auto-hospedagem, ou as duas?
10. Mobile: PWA ou nativo?

**Regulatório e compliance** (levar ao responsável de compliance/jurídico)
11. Prazo de guarda vigente e regras de alteração do prontuário (CFMV).
12. Validade de carteira de vacina e receita digital: exige assinatura ICP-Brasil? E receita de controlados (MAPA)?
    **Hipótese de trabalho (2026-11-18):** documentos emitidos pelo vet (pedido de exame, receita, atestado, carteira de vacina) **precisam de assinatura com validade legal**. Daí sai o requisito transversal **"assinatura digital de documentos do vet"**: PDF assinado (PAdES) + `Provenance.signature` no recurso FHIR. Falta definir o nível de assinatura exigido para cada documento (simples, avançada ou qualificada/ICP-Brasil, conforme a Lei 14.063/2020) e se assinatura gov.br serve [verificar com CFMV/jurídico].
13. Papéis LGPD (controlador/operador) por modelo de hospedagem.
14. Licenciamento SNOMED CT/VetSCT e VeNom para um projeto open source.

**Comunidade**
15. Contatar a UFG (perfil FHIR animal) e o grupo VeNom/VTSL. Existe grupo de trabalho veterinário na HL7 (One Health)? [verificar]

## 11. Plano proposto

| Fase | Entrega | Critério de pronto |
|------|---------|--------------------|
| **0 — Discovery** (2–4 sem) | Respostas às perguntas da seção 10, 5+ entrevistas (tutores e vets), spike Medplum | Decisão de stack registrada em ADR |
| **1 — Ficha do tutor** | Cadastro de pets, vacinas (`primarySource=false`), peso, alergias, remédios, anexos, importação CSV, exportação, **diário de sintomas (1 toque)**, **linha do tempo de fotos e peso**, lembretes iCal | Substitui a planilha atual no dia a dia |
| **2 — Acesso do vet** | Conta de vet + verificação CRMV, consentimento/QR, registro clínico, verificação de dados do tutor, auditoria visível, **upload pelo tutor da cópia de prontuário de outras clínicas** (PDF anexado, com origem "documento de clínica externa"), **tela "quem tem acesso" com revogação em 1 clique**, QR de emergência + **QR/NFC na coleira/plaquinha** | 1 clínica parceira usando em atendimentos reais |
| **3 — Interoperabilidade** | **Repasse ONG → adotante**, API FHIR pública documentada, IG "Companion Animal" publicado, carteira de vacina verificável, resumo de emergência | Um sistema externo integrado |

## Fontes
- [HL7 EU Lab — perfil de animal](https://hl7.eu/fhir/laboratory/StructureDefinition-Patient-animal-eu-lab.html)
- [UFG — perfil FHIR "Animal não humano"](https://fhir.fabrica.inf.ufg.br/ig/site/StructureDefinition-animal-definitions.html)
- [VetSCT (NLM)](https://nlm.nih.gov/research/umls/sourcereleasedocs/current/SNOMEDCT_VET) · [VTSL FAQ](https://vtsl.vetmed.vt.edu/About/faq.cfm) · [VeNom](https://en.wikipedia.org/wiki/VeNom_Coding_Group)
- [Medplum open source](https://medplum.com/open-source)
- [OpenVPMS](https://www.goodfirms.co/software/openvpms) · [openvpm](https://github.com/evangauer/openvpm) · [Ababu](https://github.com/oldauntie/ababu)
- [Res. CFMV 1.321/2020](https://www.legisweb.com.br/legislacao/?id=480427) · [Res. CFMV 1.653/2025](https://manual.cfmv.gov.br/arquivos/resolucao/1653.pdf) · [Análise Migalhas](https://www.migalhas.com.br/depeso/435877/resolucao-1-653-25-do-cfmv-na-visao-do-prontuario-medico-veterinario) · [Res. CFMV 1.071/2015](https://www.legisweb.com.br/legislacao/?id=280723)
- [TCC UNIPAMPA — carteira digital](https://repositorio.unipampa.edu.br/bitstreams/d7bfdf90-a7ff-402e-a55a-a61027c807ab/download) · [Flockr](https://canaltech.com.br/startup/flockr-app-brasileiro-quer-ser-o-veterinario-de-bolso-do-seu-pet-191259/) · [Prontuário Vet Smart](https://consumidormoderno.com.br/prontuario-vetsmart/)
