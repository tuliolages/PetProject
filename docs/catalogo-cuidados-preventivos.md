# Catálogo de cuidados preventivos (vacinas, testes, antiparasitários)

A planilha atual só cobre gatos. O sistema precisa de um catálogo **para pets em geral** que a comunidade consiga ampliar **sem mexer em código**.

## Princípios

1. **Dados, não código.** O catálogo é um conjunto de recursos FHIR (`CodeSystem`, `ValueSet`, `ActivityDefinition`) versionado no repositório do IG e escrito em **FSH** (FHIR Shorthand, compilado com SUSHI). Adicionar uma espécie ou vacina = abrir um PR.
2. **Licença aberta (CC0/CC-BY).** Os códigos são próprios do projeto, com **mapeamento opcional** para SNOMED CT/VetSCT/VeNom quando o licenciamento permitir.
3. **O catálogo sugere, o vet decide.** Intervalos e reforços servem para lembretes, não são prescrição. Os lembretes usam o intervalo **registrado pelo vet** na aplicação e só caem para o padrão do catálogo quando não há esse registro.
4. **Extensão local.** Uma instância ou clínica pode criar itens locais (`system` próprio) sem esperar o upstream, e depois propor o item ao catálogo oficial.
5. **Texto sempre presente.** Todo registro guarda `text`/`display` legível. Um item que sai do catálogo não deixa o histórico ilegível.

## Modelo

```
Espécie ──┐
          ├── Item do catálogo (CodeSystem "pet-preventive-care")
Doença ───┘      ├─ categoria: vacina | teste | antiparasitário-interno | antiparasitário-externo | endectocida | outro
(alvo)           ├─ espécies aplicáveis (1..*)
                 ├─ doenças-alvo (0..*)       ← vacina polivalente = várias doenças-alvo
                 ├─ classificação: essencial (core) | opcional (non-core) | regional
                 └─ protocolo sugerido (ActivityDefinition): idade inicial, nº de doses,
                    intervalo entre doses, reforço
```

- **Vacina polivalente** (V4, V8, V10…) é um item com várias doenças-alvo. Na aplicação, o `Immunization.protocolApplied.targetDisease` (R4) registra cada doença coberta. Assim dá para responder "este pet está protegido contra leptospirose?" mesmo quando a vacina mudou de V8 para V10.
- **Produto comercial** (marca) não entra no catálogo como conceito clínico. Fica em `Immunization.manufacturer` + `lotNumber` + texto do produto, que é o que o vet registra. Um catálogo de produtos (registro MAPA) pode vir depois, como subsistema.
- **Resultados de teste** usam um ValueSet `positivo | negativo | inconclusivo | não-realizado`, nunca booleano. Um booleano não tem como registrar inconclusivo.
- **Antiparasitário** guarda também a **duração de proteção** (ex.: 1, 3 ou 8 meses), que define o próximo lembrete.

## Lista inicial (rascunho para revisão por veterinário)

> Fonte de referência: diretrizes de vacinação da WSAVA (classificação core/non-core) [verificar versão vigente] e prática brasileira. **Precisa de revisão por um médico-veterinário antes de virar dado do sistema.**

### Espécies (MVP → expansão)
cão, gato → furão, coelho, porquinho-da-índia, hamster/roedores, aves, répteis (estes últimos quase sem vacinas e com foco em consultas e exames)

### Vacinas

| Item | Espécie | Doenças-alvo | Classif. |
|------|---------|--------------|----------|
| Antirrábica | cão, gato, furão | raiva | essencial (obrigatória em vários contextos) |
| V8 | cão | cinomose, parvovirose, adenovírus tipo 1 e 2 (hepatite/respiratória), parainfluenza, coronavírus, leptospirose (2 sorovares) | essencial* |
| V10 | cão | V8 + mais 2 sorovares de leptospirose | essencial* |
| Gripe canina / tosse dos canis | cão | *Bordetella bronchiseptica*, parainfluenza | opcional |
| Giárdia | cão | giardíase | opcional |
| Leishmaniose | cão | leishmaniose visceral | regional [verificar registro/disponibilidade] |
| V3 | gato | panleucopenia, rinotraqueíte, calicivirose | essencial |
| V4 | gato | V3 + clamidiose | essencial* |
| V5 | gato | V4 + FeLV | essencial* |
| FeLV | gato | leucemia felina | opcional (essencial para filhotes/acesso à rua, segundo a WSAVA) |
| Cinomose (furão) | furão | cinomose | essencial [verificar disponibilidade no BR] |
| Mixomatose / RHDV | coelho | mixomatose, doença hemorrágica viral | [verificar disponibilidade no BR] |

\* A parte essencial é o núcleo (cinomose/parvo/adenovírus no cão; panleucopenia/herpes/calici no gato). Os componentes extras (lepto, clamídia, FeLV) têm classificação própria por doença-alvo.

### Testes de triagem

| Item | Espécie | Observação |
|------|---------|------------|
| FIV | gato | Resultados separados mesmo quando o kit é combinado FIV/FeLV |
| FeLV | gato | |
| Leishmaniose (sorologia/PCR) | cão | regional |
| Dirofilariose | cão (gato) | Em geral num kit combinado com erliquiose/anaplasmose |
| Erliquiose, Anaplasmose | cão | |
| Giardíase | cão, gato | |
| Cinomose, Parvovirose (antígeno) | cão | Diagnóstico mais que triagem |

Kit combinado (ex.: FIV/FeLV, "4Dx") = um `DiagnosticReport` com uma `Observation` por agente.

### Antiparasitários (por categoria, não por produto)

| Categoria | Exemplos de forma | Espécies |
|-----------|-------------------|----------|
| Interno (vermífugo) | comprimido, pasta, spot-on | todas |
| Externo (pulga/carrapato) | comprimido, spot-on, coleira, spray | cão, gato, furão, coelho (cuidado: alguns são tóxicos para certas espécies) |
| Endectocida (interno + externo) | comprimido, spot-on | cão, gato |
| Preventivo de dirofilariose | comprimido, injetável | cão, gato |
| Repelente para leishmaniose | coleira, spot-on | cão |

> Alerta de segurança para o catálogo: **toxicidade por espécie** (ex.: permetrina é tóxica para gatos). O registro de um antiparasitário de cão num gato deve gerar um aviso. É candidato a regra no catálogo (`contraindicated-species`).

## Fluxo de contribuição

1. Abrir uma issue/PR com o item novo em FSH.
2. **Revisão obrigatória por um vet** (CODEOWNERS com revisores com CRMV).
3. O CI roda SUSHI + o validador FHIR e confere se todo item tem espécie, categoria e texto.
4. Release versionada do IG. As instâncias atualizam o catálogo sem migrar dados, porque os registros guardam código e texto.

## Em aberto
- Quem são os vets revisores do catálogo?
- O catálogo de **produtos** comerciais (com registro MAPA) entra agora ou depois? Ajuda a calcular a duração de proteção automaticamente, mas é muito dado para manter.
- Calendário vacinal "sugerido" por espécie e idade: mostrar ao tutor ou só ao vet? (Risco: o tutor tratar como prescrição.)
