"""Common exact journal conformance assertions."""

def expect_error(access, exact):
    assert access.returncode and exact in access.stderr, access.stderr


def counts(lab):
    return lab.query("""select (select count(*) from scoringrc.commands),
      (select count(*) from scoringrc.legs), (select count(*) from scoringrc.atom_interlock where lane='exact-rc');""",
                     role="admin")
