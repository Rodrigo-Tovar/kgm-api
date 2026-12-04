CREATE SEQUENCE alumno_matricula_seq
    AS BIGINT
    START WITH 1
    INCREMENT BY 1
    NO CYCLE;

SELECT setval(
    'alumno_matricula_seq',
    COALESCE(
        MAX(
            substring(matricula FROM '[0-9]+$')::bigint
        ),
        0
    ) + 1,
    false
)
FROM alumno
WHERE matricula ~ '^A-[A-Z]+-[0-9]+$';