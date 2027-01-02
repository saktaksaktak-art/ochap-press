import unittest
from probe_editorial_audit_reference import candidate, rebuild, dump, pack

class Proof(unittest.TestCase):
    def setUp(self):
        self.reader={"schema":"ochap.editorial-fragments.v2","date":"2027-01-03",
                     "fragments":{"v1-r1:notes":"<p>選手・日本語 & ✓</p>","v1-r1:st":"<table></table>"}}
        self.archive=pack(b'<script id="ochap-rich-payload">'+pack(dump(self.reader))+b'</script>')
        self.audit=dump({"schema":self.reader["schema"],"date":self.reader["date"],
                          "forecast_sha256":"a"*64,"fragments":self.reader["fragments"]})
        self.sidecar=pack(self.audit)

    def test_exact_rebuild(self):
        self.assertEqual(rebuild(self.archive,candidate(self.archive,self.sidecar)),self.audit)

    def test_continuation_segments(self):
        audit=dump({"schema":self.reader["schema"],"date":self.reader["date"],
                    "forecast_sha256":"a"*64,"forecast_segments":[{"races":1,"input_sha256":"b"*64}],
                    "fragments":self.reader["fragments"]})
        p=candidate(self.archive,pack(audit))
        self.assertEqual(rebuild(self.archive,p),audit)
        self.assertEqual(p["audit_metadata"]["forecast_segments"][0]["input_sha256"],"b"*64)

    def test_wrong_archive(self):
        p=candidate(self.archive,self.sidecar)
        with self.assertRaisesRegex(ValueError,"archive mismatch"):
            rebuild(self.archive+b"\n",p)

    def test_wrong_audit_hash(self):
        p=candidate(self.archive,self.sidecar)
        p["audit_metadata"]["forecast_sha256"]="b"*64
        with self.assertRaisesRegex(ValueError,"audit digest mismatch"):
            rebuild(self.archive,p)

    def test_mismatched_fragments(self):
        wrong=self.audit.replace(b"<table>",b"<div>")
        with self.assertRaisesRegex(ValueError,"fragments diverge"):
            candidate(self.archive,pack(wrong))

    def test_noncanonical_audit(self):
        with self.assertRaisesRegex(ValueError,"exactly reproducible|audit digest mismatch"):
            candidate(self.archive,pack(self.audit+b"\n"))

if __name__=="__main__":
    unittest.main()
