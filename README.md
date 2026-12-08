# PetProject (nome provisório)

Prontuário veterinário e ficha do pet num lugar só. O tutor mantém os dados do pet e o veterinário registra o atendimento clínico. Cada informação mostra quem a registrou.

> Status: **discovery**. Ainda não há código. O planejamento está em [`docs/discovery.md`](docs/discovery.md).

## Ideia em uma frase

Uma ficha que **pertence ao pet e ao tutor** (e não a uma clínica), construída sobre **HL7 FHIR**. Qualquer veterinário autorizado lê e escreve nela, e outros sistemas conseguem integrar sem adaptador sob medida.

## Princípios

1. **Proveniência explícita.** Todo dado indica se veio do tutor, de um veterinário ou de um sistema, e se foi conferido por um veterinário.
2. **O prontuário clínico é só de acréscimo.** O que o vet registra não é apagado nem sobrescrito. Correções viram uma nova versão ou uma marcação de "registrado por engano".
3. **O tutor controla o acesso.** O acesso de vets e clínicas depende de consentimento. Ele tem escopo e prazo e pode ser revogado.
4. **Padrões abertos primeiro.** FHIR R4, terminologias reconhecidas, OAuth2/OIDC e SMART on FHIR.
5. **Open source de ponta a ponta:** código, perfis FHIR e documentação.

## Licença

A definir (ver discovery, seção 8).
