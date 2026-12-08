# Limites do sistema: o que é prontuário e o que é gestão de clínica

## A regra de corte

> **O que pertence ao pet fica no núcleo. O que pertence à clínica fica fora.**

O núcleo é o **histórico clínico longitudinal**, que acompanha o pet entre clínicas e é controlado pelo tutor. Agenda, vendas, estoque e caixa são **operação de uma clínica específica**. Não fazem sentido para outra clínica e têm outro dono (a clínica, não o tutor), outro ciclo de vida e outras regras (fiscal, financeiro).

Misturar os dois foi exatamente o que criou o problema que queremos resolver: os PMS (sistemas de gestão de clínica) prendem o prontuário dentro da operação da clínica.

## Mapa de contextos

```
┌──────────────────────────── NÚCLEO: Prontuário do Pet ────────────────────────────┐
│  Dono do dado: pet/tutor · Acesso: consentimento · Escopo: entre clínicas         │
│                                                                                    │
│  Pet e tutores · Vacinas · Alergias · Condições · Medicamentos (relato e receita)  │
│  Consultas/notas clínicas · PEDIDOS E RESULTADOS DE EXAMES · Procedimentos         │
│  Anexos · Proveniência · Consentimento · Auditoria · Catálogo preventivo           │
└───────────────▲───────────────────────────────────────────────▲────────────────────┘
                │ FHIR API + eventos (Subscriptions)            │ FHIR / e-mail / upload
┌───────────────┴──────────────┐                 ┌──────────────┴─────────────────────┐
│  GESTÃO DE CLÍNICA (PMS)     │                 │  INTEGRAÇÕES EXTERNAS              │
│  Dono: a clínica             │                 │  Laboratórios · Imagem (PACS)      │
│  Agenda · Vendas/PDV         │                 │  SinPatinhas · PMS de terceiros    │
│  Estoque · Financeiro/caixa  │                 │  Dispositivos                      │
│  NF-e/NFS-e · Comissões      │                 └────────────────────────────────────┘
│  Banho e tosa · Internação   │
│  (operacional)               │
│  → nosso (futuro) OU de      │
│    terceiros, sempre via API │
└──────────────────────────────┘
```

### Zonas cinzentas (e onde ficam)

| Item | Decisão proposta | Por quê |
|------|------------------|---------|
| **Agendamento** | PMS. O núcleo recebe só uma *projeção* somente-leitura (`Appointment`) para o tutor ver "próxima consulta" | A agenda é da clínica (horários, salas, profissionais), mas o tutor quer ver a dele |
| **Receita** | Núcleo (`MedicationRequest`) | É ato clínico, e o histórico de remédios é do pet |
| **Venda/dispensação do remédio** | PMS | É transação comercial. Opcionalmente gera `MedicationDispense` no núcleo |
| **Procedimento realizado** (cirurgia, castração) | Núcleo (`Procedure`) | Clínico |
| **Cobrança do procedimento** | PMS (`ChargeItem`/`Invoice` *se* o PMS for FHIR) | Financeiro |
| **Internação** | Clínico (evolução, prescrições, sinais) → núcleo. Ocupação de baia e diárias → PMS | Mesma regra |
| **Banho e tosa** | PMS. No máximo uma observação clínica relevante ("lesão de pele notada") vai ao núcleo | Não é clínico |
| **Lembretes de vacina** | Núcleo (vêm do histórico) | Ver catálogo preventivo |
| **Orçamento de tratamento** | PMS | Comercial |

**Recomendação:** o PMS é **outro sistema**, num repositório separado e numa fase futura (ou nunca, se a integração com PMS de terceiros bastar). O núcleo **nunca depende** do PMS. Um vet autônomo usa só o núcleo.

---

## Exames: pedido → resultado (fica no núcleo)

### Modelo FHIR

```
ServiceRequest (pedido)          → quem pediu, o quê, por quê, prioridade
   │  status: draft → active → completed | revoked
   ├── Specimen (amostra)        → tipo (sangue, urina, fezes), coleta, jejum
   └── DiagnosticReport (laudo)  → status: registered → partial → final → amended
          ├── Observation × N    → cada analito (hematócrito, ALT, creatinina…)
          ├── presentedForm      → PDF original do laboratório (sempre guardar)
          └── performer          → laboratório / vet que interpretou
```

### Cenários que precisam funcionar

| Cenário | Fluxo |
|---------|-------|
| Vet pede e o laboratório externo integrado devolve | `ServiceRequest` → laboratório recebe via API → `DiagnosticReport` final com `Observation` estruturada |
| Vet pede e o laboratório não é integrado | O pedido sai em PDF/QR → o resultado volta por e-mail de entrada ou upload → PDF anexado, extração estruturada opcional e revisada |
| Tutor leva o pet a um laboratório por conta própria | Upload pelo tutor → origem `owner-reported` / `extracted-from-document` |
| Exame no consultório (teste rápido FIV/FeLV, glicemia) | O vet registra direto: `Observation` com `performer` = vet |
| Resultado corrigido pelo laboratório | Novo status `amended`. A versão anterior fica no histórico |

### Particularidades veterinárias

- **Valor de referência depende da espécie** (e às vezes de raça e idade) **e do laboratório.** Por isso guardar sempre o `referenceRange` que veio *no laudo* (com `appliesTo` = espécie), e não um valor nosso "padrão".
- **Unidades:** usar UCUM. Laboratórios diferentes usam unidades diferentes (mg/dL vs µmol/L para creatinina), e a conversão precisa estar certa para o gráfico de evolução não mentir.
- **Gráfico de evolução** (ex.: creatinina de um gato renal ao longo de anos, vindo de três laboratórios) é um **valor forte para o vet**, e só existe se o dado for estruturado e de várias origens. É o argumento central da seção 1.1 do discovery na prática.
- **Codificação de analitos:** LOINC cobre boa parte dos exames laboratoriais, inclusive veterinários. O que faltar vira CodeSystem próprio com mapeamento.
- **Painéis** (hemograma, bioquímico, perfil renal) = `DiagnosticReport` com várias `Observation`. Podem estar no catálogo como itens pedíveis (`ActivityDefinition`/`ObservationDefinition`).

## Em aberto
- ~~Quem são os laboratórios dominantes e quais têm API?~~ Pesquisado (ver abaixo). Falta confirmar direto com Provet, TECSA e SimplesVet se existe integração não pública.
- Um pedido de exame precisa de assinatura do vet com validade legal? (Mesma questão da receita, ver discovery §10, item 12.)
- ~~Construímos um PMS próprio algum dia?~~ **Sim** (2026-11-18), como sistema separado. Ver a visão de suíte modular no [ADR 0002](adr/0002-prontuario-separado-de-gestao-de-clinica.md).

## Respostas (2026-11-18)
- **Laboratórios:** ver a pesquisa abaixo.

## Pesquisa: laboratórios veterinários no Brasil (2026-11-18)

### Quem domina
| Laboratório | Grupo | Porte / observações |
|-------------|-------|---------------------|
| **Provet** | **Petlove** (que também é dona do Prontuário **Vet Smart**) | Líder segundo a imprensa. Modelo lab-to-lab, 15 mil+ clínicas, hospitais e laboratórios, 300+ cidades. Expandindo para fora de SP (BH). |
| **TECSA** | **Grupo Pet Care** (dono de hospitais e laboratórios, comprou o CIAPAV) | Segundo lugar. ISO 17025/INMETRO. Pedido por formulário na Área do Cliente e resultado em até 7 dias úteis (varia por exame). |
| Outros | Redes regionais menores + laboratórios universitários (ex.: LACVET/UFRGS) | Não há ranking público confiável |
| **IDEXX** | Internacional | Analisadores **dentro da clínica** (VetLab Station) + portal VetConnect PLUS. Integração com PMS por **programa de parceria fechado** (sem API pública documentada). Disponibilidade e integrações no Brasil: [verificar] |

### Como os resultados chegam hoje
- **Não encontrei nenhuma API pública** de laboratório veterinário brasileiro.
- A entrega é por **portal do laboratório** (área do cliente) e **PDF por e-mail**. Uma reclamação pública confirma "resultados enviados como anexo no e-mail cadastrado".
- Alguns PMS (ex.: SimplesVet) anunciam "integração com laboratórios", mas não deu para confirmar com quais nem como [verificar com os fornecedores].
- Os dois maiores laboratórios pertencem a grupos que também têm **sistema de prontuário (Petlove/Vet Smart) ou hospitais (Pet Care)**, então podem ver um prontuário aberto como concorrente ou como canal. Isso influencia a estratégia de parceria.

### Estratégia proposta
1. **Agora (F2):** **e-mail de entrada por pet + upload de PDF** (ver [canais-de-dados.md](canais-de-dados.md)) cobre 100% dos laboratórios sem depender de ninguém. O PDF original é sempre guardado, e a extração estruturada (analito, valor, unidade, referência) é **sempre revisada** antes de virar `Observation`.
2. **Extratores por laboratório:** os laudos dos grandes laboratórios têm layout fixo. Um extrator específico para Provet e TECSA dá dados estruturados confiáveis sem precisar de parceria. É contribuição fácil da comunidade.
3. **"Porta de entrada FHIR" para laboratórios:** um endpoint simples e documentado (`POST DiagnosticReport` com autenticação de laboratório), com exemplos e SDK. Barreira baixa para laboratórios **pequenos e regionais**, que não têm integração com ninguém e ganham um diferencial.
4. **Parcerias com os grandes (F3+):** abordar Provet/TECSA depois de existir base de usuários. IDEXX via programa de parceiros.
5. **Analisadores dentro da clínica** (hemograma e bioquímica no consultório) costumam falar HL7 v2 ou ASTM com middleware [verificar]. É uma integração do lado da clínica, candidata ao app de gestão (ADR 0002).

### Fontes
[Brazil Journal: Petlove compra a Provet](https://braziljournal.com/petlove-compra-a-provet-entrando-em-laboratorios) · [Jornal do Brás: expansão Provet](https://jornaldobras.com.br/noticia/127983/provet-escolhe-belo-horizonte-para-primeira-expansao-fora-de-sao-paulo-em-39-anos) · [Pet Care adquire CIAPAV](https://fusoesaquisicoes.com/acontece-no-setor/grupo-pet-care-conclui-primeira-aquisicao-de-2023/) · [Portfólio TECSA 2026](https://tecsa.com.br/wp-content/uploads/2026/07/PORTFOLIO-TECSA-2026-SP-060726.pdf) · [Reclame Aqui: Provet resultados](https://www.reclameaqui.com.br/provet/resultado-de-exames_FRg2zQIAjXPea0WM/) · [IDEXX VetConnect](https://idexx.com/en/equine/services/vetconnect) · [IDEXX: pedido de integração](https://www.idexx.com/en/veterinary/software-services/idexx-practice-management-software-integration-request-form/) · [B2B Stack: SimplesVet](https://www.b2bstack.com.br/compare/simplesvet-vs-vetus)
- **Assinatura do pedido de exame:** hipótese de que **precisa** de validade legal. Virou requisito transversal de assinatura digital (discovery §10, item 12).
