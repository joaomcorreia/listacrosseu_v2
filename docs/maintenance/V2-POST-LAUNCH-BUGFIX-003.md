# V2 post-launch bugfix 003: concurrent city creation

`_resolve_or_create_city` previously relied on a country row lock to serialize a city lookup and insert. SQLite does not provide the row-level locking behavior this relies on, so concurrent requests could both miss the city and one could fail on the unique country/slug constraint.

The create now runs inside a nested atomic savepoint. If a concurrent request wins the unique-key race, the failed savepoint is rolled back and the helper re-reads the country's cities using the same normalized-name comparison. It returns the matching row only when one exists and otherwise preserves the original integrity error.

Regression coverage simulates both a matching concurrent insert and an unrelated integrity conflict. No schema or migration change is required.
