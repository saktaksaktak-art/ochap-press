"""Offline diagnostics regression: same fetch, same return/exception, no extra requests."""
import contextlib
import io
import json
import socket
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.error import HTTPError, URLError
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import popularity_enrichment as p
import official_list_confirmation as official

LIST='https://www.boatrace.jp/owpc/pc/race/resultlist?hd=20261206&jcd=14'
DETAIL='https://www.boatrace.jp/owpc/pc/race/raceresult?hd=20261206&jcd=07&rno=7'

class FetchDiagnosticsTests(unittest.TestCase):
    def invoke(self,url,response=None,error=None,expected=None):
        stderr=io.StringIO()
        with patch.object(p,'urlopen',return_value=response,side_effect=error) as opened, contextlib.redirect_stderr(stderr):
            if expected is None:
                self.assertEqual(p.fetch_html(url),b'<html>ok</html>')
            else:
                with self.assertRaises(expected) as cm:p.fetch_html(url)
                if error is not None:self.assertIs(cm.exception,error)
            opened.assert_called_once()
            request=opened.call_args.args[0]
            self.assertEqual(request.full_url,url)
            self.assertEqual(request.get_header('User-agent'),'OchaPPressResults/1.2')
            self.assertEqual(request.get_header('Accept'),'text/html')
            self.assertEqual(opened.call_args.kwargs,{'timeout':10})
        event=json.loads(stderr.getvalue())
        self.assertEqual(event['event'],'official_fetch_diagnostic')
        self.assertGreaterEqual(event['elapsed_ms'],0)
        self.assertEqual(event['date'],'20261206')
        self.assertEqual(event['venue_code'],'14' if url==LIST else '07')
        self.assertEqual(event['race_no'],None if url==LIST else '7')
        self.assertEqual(event['operation'],'official_list' if url==LIST else 'popularity')
        self.assertNotIn('PRIVATE',stderr.getvalue())
        return event
    def response(self,url,status=200,raw=b'<html>ok</html>',redirect=None):
        obj=Mock()
        obj.__enter__=Mock(return_value=obj)
        obj.__exit__=Mock(return_value=False)
        obj.status=status
        obj.geturl.return_value=redirect or url
        obj.read.return_value=raw
        return obj
    def test_shared_transport_and_success(self):
        self.assertIs(official.fetch_html,p.fetch_html)
        for url in (LIST,DETAIL):
            response=self.response(url)
            event=self.invoke(url,response=response)
            response.read.assert_called_once_with(2_000_001)
            self.assertEqual((event['success'],event['http_status'],event['stage'],event['exception_type']),(True,200,'complete',None))
    def test_http_errors(self):
        for code in (403,429,503):
            error=HTTPError(LIST,code,'PRIVATE',{},None)
            event=self.invoke(LIST,error=error,expected=HTTPError)
            self.assertEqual((event['success'],event['http_status'],event['stage'],event['exception_type']),(False,code,'open','HTTPError'))
    def test_timeout_and_dns(self):
        for reason in (TimeoutError('PRIVATE'),socket.gaierror(-2,'PRIVATE')):
            event=self.invoke(DETAIL,error=URLError(reason),expected=URLError)
            self.assertEqual(event['exception_type'],'URLError')
            self.assertEqual(event['reason_type'],type(reason).__name__)
            self.assertIsNone(event['http_status'])
        event=self.invoke(LIST,error=TimeoutError('PRIVATE'),expected=TimeoutError)
        self.assertEqual(event['exception_type'],'TimeoutError')
    def test_response_validation_and_size(self):
        for response,stage,status in ((self.response(LIST,redirect='https://example.invalid/PRIVATE'),'response_validation',200),
                                      (self.response(LIST,status=503),'response_validation',503),
                                      (self.response(LIST,raw=b'x'*2_000_001),'size_validation',200)):
            event=self.invoke(LIST,response=response,expected=ValueError)
            self.assertEqual((event['stage'],event['http_status'],event['exception_type']),(stage,status,'ValueError'))
    def test_read_exception(self):
        response=self.response(LIST)
        response.read.side_effect=TimeoutError('PRIVATE')
        event=self.invoke(LIST,response=response,expected=TimeoutError)
        self.assertEqual((event['stage'],event['http_status']),('read',200))
    def test_logging_failure_cannot_mask_original(self):
        original=HTTPError(LIST,429,'PRIVATE',{},None)
        with patch.object(p,'urlopen',side_effect=original),patch('builtins.print',side_effect=OSError('log failed')):
            with self.assertRaises(HTTPError) as cm:p.fetch_html(LIST)
            self.assertIs(cm.exception,original)
        with patch.object(p,'urlopen',return_value=self.response(DETAIL)),patch('builtins.print',side_effect=OSError('log failed')):
            self.assertEqual(p.fetch_html(DETAIL),b'<html>ok</html>')

if __name__=='__main__':unittest.main()
