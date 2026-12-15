INSERT INTO decisions(signal_id,symbol,accepted,reason,evidence,decided_at,dedupe_key)
SELECT s.id,s.symbol,false,'Verified excerpt does not support a long entry',
  jsonb_build_object('headline',n.headline,'url',n.url),s.created_at,'verify:'||s.id||':not-entry'
FROM signals s JOIN news n ON n.id=s.news_id AND n.content_hash=s.content_hash
WHERE n.analysis_status='abstained'
  AND NOT EXISTS (SELECT 1 FROM decisions existing WHERE existing.signal_id=s.id)
ON CONFLICT DO NOTHING;

UPDATE ai_usage
SET usd=(input_tokens*0.30+output_tokens*2.50)/1000000
WHERE model='gemini-3.5-flash-lite' AND usd IS NULL
  AND input_tokens IS NOT NULL AND output_tokens IS NOT NULL;
