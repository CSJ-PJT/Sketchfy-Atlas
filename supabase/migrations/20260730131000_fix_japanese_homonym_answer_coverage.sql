-- Restore complete multilingual acceptance for the Korean homonym "눈" and
-- disambiguate Japanese display translations that collapsed distinct active
-- drawing prompts into the same answer. Data-only migration; no RPC contract,
-- scoring rule, realtime event, or schema change.
begin;

do $$
begin
  if (select count(*) from public.sketchfy_words where enabled and word_ko = '눈') <> 1 then
    raise exception 'JAPANESE_HOMONYM_NUN_NOT_FOUND';
  end if;
end;
$$;

insert into public.sketchfy_word_answer_aliases (word_id, locale, answer)
select word.id, alias.locale, alias.answer
from public.sketchfy_words as word
cross join (
  values
    ('en', 'snow'),
    ('ja', '雪'), ('ja', 'ゆき'),
    ('zh-CN', '雪'),
    ('es', 'nieve')
) as alias(locale, answer)
where word.word_ko = '눈'
on conflict (word_id, locale, answer) do nothing;

do $$
begin
  if (select count(*) from public.sketchfy_words where enabled and word_ko in (
    '주택', '집', '고모부', '외삼촌', '남성', '남자', '밥', '쌀밥',
    '깨', '참깨', '변기', '화장실', '공책', '노트', '농사', '농업',
    '그릇', '믹싱볼', '가요', '대중가요', '교대', '교체', '공연장', '극장',
    '고객', '손님', '시장', '시장통', '남동생', '동생', '고국', '고향',
    '교수님', '대학교수', '가지', '나뭇가지', '해변', '해안', '귀', '들',
    '고기', '살', '경찰', '경찰관', '나물', '채소', '기차역', '역'
  )) <> 48 then
    raise exception 'JAPANESE_HOMONYM_ACTIVE_WORD_PRECONDITION_FAILED';
  end if;
end;
$$;

with corrections(word_ko, translation_text, reading) as (
  values
    ('주택', '住宅', 'じゅうたく'),
    ('집', '家', 'いえ'),
    ('고모부', '父方の叔母の夫', 'ちちかたのおばのおっと'),
    ('외삼촌', '母方の叔父', 'ははかたのおじ'),
    ('남성', '男性', 'だんせい'),
    ('남자', '男', 'おとこ'),
    ('밥', 'ご飯', 'ごはん'),
    ('쌀밥', '白ご飯', 'しろごはん'),
    ('깨', 'ごま', 'ごま'),
    ('참깨', '白ごま', 'しろごま'),
    ('변기', '便器', 'べんき'),
    ('화장실', 'トイレ', 'といれ'),
    ('공책', '学習帳', 'がくしゅうちょう'),
    ('노트', 'ノート', 'のーと'),
    ('농사', '農作業', 'のうさぎょう'),
    ('농업', '農業', 'のうぎょう'),
    ('그릇', '器', 'うつわ'),
    ('믹싱볼', 'ミキシングボウル', 'みきしんぐぼうる'),
    ('가요', '歌謡曲', 'かようきょく'),
    ('대중가요', 'ポップソング', 'ぽっぷそんぐ'),
    ('교대', '交替', 'こうたい'),
    ('교체', '交換', 'こうかん'),
    ('공연장', '公演会場', 'こうえんかいじょう'),
    ('극장', '劇場', 'げきじょう'),
    ('고객', '顧客', 'こきゃく'),
    ('손님', 'お客さん', 'おきゃくさん'),
    ('시장', '市場', 'いちば'),
    ('시장통', '市場の通り', 'いちばのとおり'),
    ('남동생', '弟', 'おとうと'),
    ('동생', '年下のきょうだい', 'とししたのきょうだい'),
    ('고국', '祖国', 'そこく'),
    ('고향', '故郷', 'ふるさと'),
    ('교수님', '先生', 'せんせい'),
    ('대학교수', '教授', 'きょうじゅ'),
    ('가지', '枝', 'えだ'),
    ('나뭇가지', '木の枝', 'きのえだ'),
    ('해변', 'ビーチ', 'びーち'),
    ('해안', '海岸', 'かいがん'),
    ('귀', '耳', 'みみ'),
    ('들', '野原', 'のはら'),
    ('고기', '肉', 'にく'),
    ('살', '肉身', 'にくしん'),
    ('경찰', '警察', 'けいさつ'),
    ('경찰관', '警察官', 'けいさつかん'),
    ('나물', 'ナムル', 'なむる'),
    ('채소', '野菜', 'やさい'),
    ('기차역', '鉄道駅', 'てつどうえき'),
    ('역', '駅', 'えき')
)
update public.sketchfy_word_translations as translation
set
  translation_text = correction.translation_text,
  reading = correction.reading,
  character_count = char_length(correction.translation_text),
  word_count = 1,
  review_status = 'approved',
  updated_at = now()
from corrections as correction
join public.sketchfy_words as word
  on word.word_ko = correction.word_ko
where translation.word_id = word.id
  and translation.locale = 'ja';

commit;
