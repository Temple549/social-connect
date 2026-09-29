# Engineering Rules

1. Inspect existing implementation before creating new files.
2. Prefer extending existing patterns over duplicating them.
3. Keep tenant isolation in every resource operation.
4. Keep routes thin.
5. Keep controllers HTTP-focused.
6. Keep services responsible for business logic.
7. Keep provider SDK calls inside provider/integration modules.
8. Do not add arbitrary fields to models without updating DATA_MODEL.md.
9. Do not add an endpoint without updating API_SPEC.md.
10. Do not change architecture silently; record meaningful decisions.
11. Test both happy paths and isolation/error paths.
12. Do not mark tasks complete without verification.
13. Keep changes narrowly scoped to the current task.
14. Avoid speculative abstractions until a real use case requires them.
15. Prefer explicit, readable code over clever shortcuts.
16. Do not expose secrets in logs, responses, tests, fixtures, or commits.
17. When external API behavior is uncertain, verify current provider documentation before implementation.
18.ensure the code you generate is perfect and will not generate future bugs 
19. use an approach that a senior dev with over 15 years experience will use