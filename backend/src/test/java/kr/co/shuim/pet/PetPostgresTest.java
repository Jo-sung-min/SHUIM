package kr.co.shuim.pet;

import com.fasterxml.jackson.databind.ObjectMapper;
import kr.co.shuim.records.RecordsDtos;
import kr.co.shuim.records.RecordsService;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.*;
import java.util.*;
import java.util.concurrent.Executors;
import static org.junit.jupiter.api.Assertions.*;

/** Disposable loopback database only. Never reads application credentials. */
@EnabledIfEnvironmentVariable(named = "SOROW_TEST_DATABASE_URL", matches = "jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/sorow_test")
class PetPostgresTest {
    JdbcClient jdbc; TransactionTemplate tx; PetService pets; RecordsService records; String schema, uid;
    final String date = "2026-11-11";
    final PetService.Answers full = new PetService.Answers("지쳤어", 3, "일", "오늘은 잠깐 쉬었어요.", "휴식");
    @BeforeEach void setup() {
        schema = "moru_test_" + UUID.randomUUID().toString().replace("-", "");
        var ds = new DriverManagerDataSource(System.getenv("SOROW_TEST_DATABASE_URL") + "?currentSchema=" + schema, "sorow_test", "");
        Flyway.configure().dataSource(ds).schemas(schema).defaultSchema(schema).locations("classpath:db/migration").load().migrate();
        jdbc = JdbcClient.create(ds); tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
        var mapper = new ObjectMapper();
        pets = new PetService(jdbc, mapper, Clock.fixed(Instant.parse("2026-11-10T22:00:00Z"), ZoneId.of("Asia/Seoul")));
        records = new RecordsService(jdbc, mapper);
        uid = UUID.randomUUID().toString();
        jdbc.sql("INSERT INTO users(id,nick,role,is_anonymous) VALUES (?,'moru test','user',false)").param(uid).update();
    }
    @AfterEach void cleanup() {
        if (jdbc != null && schema.matches("moru_test_[a-f0-9]{32}")) jdbc.sql("DROP SCHEMA " + schema + " CASCADE").update();
    }
    PetService.View write() { return tx.execute(s -> pets.journal(uid, new PetService.JournalInput(date, full))); }
    private PetService.View encounter(String stage) {
        return tx.execute(s -> pets.encounter(uid, new PetService.EncounterInput(stage)));
    }
    @Test void firstMeetingResumesAcrossRequestsAndGrantsTheRoomOnlyOnce() throws Exception {
        var first = tx.execute(s -> pets.get(uid));
        assertEquals("window", first.encounterStage());
        assertFalse(first.ownedHomes().contains(11));
        assertEquals(400, assertThrows(kr.co.shuim.config.ApiException.class, () -> encounter(null)).status());
        assertEquals(400, assertThrows(kr.co.shuim.config.ApiException.class, () -> encounter("missing")).status());
        assertEquals(409, assertThrows(kr.co.shuim.config.ApiException.class, () -> encounter("hatch")).status());
        for (var stage : List.of("path", "egg", "home", "incubator", "hatch")) {
            assertEquals(stage, encounter(stage).encounterStage());
            assertEquals(stage, encounter("window").encounterStage());
            assertEquals(stage, tx.execute(s -> pets.get(uid)).encounterStage());
        }
        try (var pool = Executors.newFixedThreadPool(2)) {
            var requests = pool.invokeAll(List.<java.util.concurrent.Callable<PetService.View>>of(
                () -> encounter("complete"), () -> encounter("complete")));
            for (var request : requests) {
                var result = request.get();
                assertEquals("complete", result.encounterStage());
                assertEquals(11, result.homeId());
                assertEquals(List.of(0, 11), result.ownedHomes());
                assertEquals(first.points(), result.points());
                assertEquals(first.food(), result.food());
                assertEquals(first.xp(), result.xp());
                assertEquals(0, result.reward());
            }
        }
        tx.execute(s -> pets.home(uid, new PetService.HomeInput(0)));
        assertEquals(0, encounter("complete").homeId());
        assertEquals(0, encounter("egg").homeId());
        assertEquals(11, tx.execute(s -> pets.home(uid, new PetService.HomeInput(11))).homeId());
        String other = UUID.randomUUID().toString();
        jdbc.sql("INSERT INTO users(id,nick,role,is_anonymous) VALUES (?,'other','user',false)").param(other).update();
        var otherPet = tx.execute(s -> pets.get(other));
        assertEquals("window", otherPet.encounterStage());
        assertEquals(List.of(0), otherPet.ownedHomes());
    }
    @Test void buyingEatingAndRetryingUseTheSamePrivateBagAndWallet() {
        var start = tx.execute(s -> pets.get(uid));
        var buy = new PetService.PantryInput("riceball", start.pantryRevision());
        var bought = tx.execute(s -> pets.pantry(uid, buy, true));
        assertEquals(start.points() - 3, bought.points());
        assertEquals(1, bought.pantry().get("riceball"));
        assertThrows(kr.co.shuim.config.ApiException.class, () -> tx.execute(s -> pets.pantry(uid, buy, true)));
        var eat = new PetService.PantryInput("riceball", bought.pantryRevision());
        var eaten = tx.execute(s -> pets.pantry(uid, eat, false));
        assertTrue(eaten.pantry().isEmpty());
        assertEquals(bought.xp() + 2, eaten.xp());
        assertThrows(kr.co.shuim.config.ApiException.class, () -> tx.execute(s -> pets.pantry(uid, eat, false)));
        jdbc.sql("UPDATE user_pets SET visit_points=0 WHERE user_id=?").param(uid).update();
        var empty = new PetService.PantryInput("riceball", eaten.pantryRevision());
        assertThrows(kr.co.shuim.config.ApiException.class, () -> tx.execute(s -> pets.pantry(uid, empty, false)));
        assertThrows(kr.co.shuim.config.ApiException.class, () -> tx.execute(s -> pets.pantry(uid, empty, true)));
        assertEquals(eaten.pantryRevision(), tx.execute(s -> pets.get(uid)).pantryRevision());
    }
    @Test void cliffFurnitureIsSeededOnceAndSavedIndependently() {
        tx.execute(s -> pets.get(uid));
        jdbc.sql("UPDATE user_pets SET visit_points=35 WHERE user_id=?").param(uid).update();
        var coast = tx.execute(s -> pets.home(uid, new PetService.HomeInput(9, 0)));
        assertEquals(35, coast.points());
        assertEquals(2, coast.placed().size());
        tx.execute(s -> pets.decorate(uid, new PetService.DecorInput("rug", 121, 452, false)));
        assertThrows(kr.co.shuim.config.ApiException.class, () -> tx.execute(s -> pets.home(uid, new PetService.HomeInput(10, 0))));
        var summit = tx.execute(s -> pets.home(uid, new PetService.HomeInput(10, 35)));
        assertEquals(0, summit.points());
        assertThrows(kr.co.shuim.config.ApiException.class, () -> tx.execute(s -> pets.decorate(uid, new PetService.DecorInput("rug", 200, 430, false, 9))));
        assertTrue(summit.placed().contains(new PetService.Placed("rug", 230, 535)));
        var back = tx.execute(s -> pets.home(uid, new PetService.HomeInput(9, 0)));
        assertTrue(back.placed().contains(new PetService.Placed("rug", 121, 452)));
    }
    @Test void changingAppearancePreservesProgressAndIsIdempotent() {
        var before = tx.execute(s -> pets.get(uid));
        var changed = tx.execute(s -> pets.appearance(uid, new PetService.AppearanceInput("noa")));
        assertEquals("noa", changed.appearance());
        assertEquals(before.name(), changed.name()); assertEquals(before.xp(), changed.xp());
        assertEquals(before.food(), changed.food()); assertEquals(before.points(), changed.points());
        assertEquals(before.homeId(), changed.homeId());
        assertEquals(changed, tx.execute(s -> pets.appearance(uid, new PetService.AppearanceInput("noa"))));
        assertEquals("noa", tx.execute(s -> pets.get(uid)).appearance());
    }
    @Test void everyAppearanceCanBeSavedAndReadBack() {
        var appearances = List.of("moru", "noa", "leo", "lumi", "moring", "bamu", "mongul", "kkomi");
        assertEquals(appearances, tx.execute(s -> pets.get(uid)).appearances());
        for (String id : appearances) {
            var view = tx.execute(s -> pets.appearance(uid, new PetService.AppearanceInput(id)));
            assertEquals(id, view.appearance());
            assertEquals(id, tx.execute(s -> pets.get(uid)).appearance());
        }
        assertThrows(Exception.class, () -> tx.execute(s -> pets.appearance(uid, new PetService.AppearanceInput("dragon"))));
        assertEquals("kkomi", tx.execute(s -> pets.get(uid)).appearance());
    }
    @Test void kkomiEarnsDistinctInteractionsOnSelectedDaysWithoutDecay() {
        tx.execute(s -> pets.get(uid));
        jdbc.sql("UPDATE user_pets SET xp = 720 WHERE user_id = ?").param(uid).update();
        assertEquals(0, tx.execute(s -> pets.appearance(uid, new PetService.AppearanceInput("kkomi"))).affinity());
        assertEquals(1, tx.execute(s -> pets.care(uid, new PetService.CareInput("touch"))).affinity());
        assertEquals(1, tx.execute(s -> pets.care(uid, new PetService.CareInput("touch"))).affinity());
        assertEquals(2, tx.execute(s -> pets.care(uid, new PetService.CareInput("praise"))).affinity());
        assertEquals(3, tx.execute(s -> pets.care(uid, new PetService.CareInput("love"))).affinity());
        assertEquals(3, tx.execute(s -> pets.care(uid, new PetService.CareInput("hug"))).affinity());
        tx.execute(s -> pets.appearance(uid, new PetService.AppearanceInput("moru")));
        var later = new PetService(jdbc, new ObjectMapper(), Clock.fixed(Instant.parse("2026-11-20T22:00:00Z"), ZoneId.of("Asia/Seoul")));
        assertEquals(0, tx.execute(s -> later.care(uid, new PetService.CareInput("love"))).affinity());
        assertEquals(3, tx.execute(s -> later.appearance(uid, new PetService.AppearanceInput("kkomi"))).affinity());
        assertEquals(4, tx.execute(s -> later.care(uid, new PetService.CareInput("love"))).affinity());
    }
    @Test void visitsAndRecordsPayOnlyOnceAndPurchasesAreIdempotent() throws Exception {
        try (var pool = Executors.newFixedThreadPool(4)) {
            var visits = pool.invokeAll(List.of(
                () -> tx.execute(s -> pets.get(uid)), () -> tx.execute(s -> pets.get(uid)),
                () -> tx.execute(s -> pets.get(uid)), () -> tx.execute(s -> pets.get(uid))));
            for (var visit : visits) visit.get();
        }
        // 방을 열면 날씨 도감 포인트(처음 본 하늘마다 +5)도 함께 들어온다
        assertEquals(10 + ledger("weather:%"), tx.execute(s -> pets.get(uid)).points());
        assertEquals(30 + ledger("weather:%"), write().points());
        assertEquals(30 + ledger("weather:%"), write().points());
        jdbc.sql("UPDATE user_pets SET xp=60,visit_points=60 WHERE user_id=?").param(uid).update();
        try (var pool = Executors.newFixedThreadPool(2)) {
            var buys = pool.invokeAll(List.of(
                () -> tx.execute(s -> pets.home(uid, new PetService.HomeInput(1))),
                () -> tx.execute(s -> pets.home(uid, new PetService.HomeInput(1)))));
            for (var buy : buys) buy.get();
        }
        var current = tx.execute(s -> pets.get(uid));
        assertEquals(0, current.points()); assertEquals(1, current.homeId());
        assertEquals(List.of(0,1), current.ownedHomes());
        assertEquals(0, tx.execute(s -> pets.home(uid, new PetService.HomeInput(0))).points());
        assertEquals(1, tx.execute(s -> pets.home(uid, new PetService.HomeInput(1))).homeId());
        assertThrows(Exception.class, () -> tx.execute(s -> pets.home(uid, new PetService.HomeInput(2))));
        assertEquals(0, tx.execute(s -> pets.get(uid)).points());
    }
    @Test void repeatedAndConcurrentSavesHaveOneRewardAndOneMemo() throws Exception {
        try (var pool = Executors.newFixedThreadPool(4)) {
            var results = pool.invokeAll(List.of(this::write, this::write, this::write, this::write));
            int rewards = 0;
            for (var result : results) rewards += ((PetService.View) result.get()).reward();
            assertEquals(5, rewards);
        }
        var view = tx.execute(s -> pets.get(uid));
        assertEquals(14, view.food()); assertEquals(20, view.xp()); assertEquals(5, view.earned());
        assertEquals(1L, jdbc.sql("SELECT count(*) FROM memos WHERE user_id=?").param(uid).query(Long.class).single());
        assertEquals(full, view.answers());
    }
    static Map<String, RecordsDtos.Entry> cats(String... ids) {
        var out = new LinkedHashMap<String, RecordsDtos.Entry>();
        for (String id : ids) out.put(id, new RecordsDtos.Entry(1, 1, "조금 나아졌어"));
        return out;
    }
    @Test void todaysRecordsFeedMoruOncePerCategoryUpToFive() {
        var withPet = new RecordsService(jdbc, new ObjectMapper(), pets);
        var today = LocalDate.parse(date);
        var start = tx.execute(s -> pets.get(uid));
        assertEquals(9, start.food()); assertEquals(0, start.earned()); assertEquals(10 + ledger("weather:%"), start.points());
        tx.executeWithoutResult(s -> withPet.saveDay(uid, today, new RecordsDtos.DayInput(cats("mind", "body", "work"), null)));
        var three = tx.execute(s -> pets.get(uid));
        assertEquals(12, three.food()); assertEquals(3, three.earned()); assertEquals(12, three.xp()); assertEquals(22 + ledger("weather:%"), three.points());
        // Saving the same day again, or after deleting an entry, never pays twice.
        tx.executeWithoutResult(s -> withPet.saveDay(uid, today, new RecordsDtos.DayInput(cats("mind"), null)));
        tx.executeWithoutResult(s -> withPet.saveDay(uid, today, new RecordsDtos.DayInput(cats("mind", "body", "work"), null)));
        assertEquals(12, tx.execute(s -> pets.get(uid)).food());
        // Seven categories still stop at five; a past date earns nothing.
        tx.executeWithoutResult(s -> withPet.saveDay(uid, today, new RecordsDtos.DayInput(cats("mind", "body", "work", "money", "relation", "c_a", "c_b"), null)));
        tx.executeWithoutResult(s -> withPet.saveDay(uid, today.minusDays(1), new RecordsDtos.DayInput(cats("mind", "body"), null)));
        var five = tx.execute(s -> pets.get(uid));
        assertEquals(14, five.food()); assertEquals(5, five.earned()); assertEquals(30 + ledger("weather:%"), five.points());
        // The older five-question diary shares the same five slots.
        assertEquals(0, write().reward());
        assertEquals(14, tx.execute(s -> pets.get(uid)).food());
    }
    @Test void journalRowsWrittenElsewhereAreSettledOnTheNextVisit() {
        jdbc.sql("INSERT INTO journal_entries (user_id, date, cat, score, delta, note) VALUES (?, ?, 'mind', 1, 1, ''), (?, ?, 'body', 0, 0, '')")
            .param(uid).param(LocalDate.parse(date)).param(uid).param(LocalDate.parse(date)).update();
        var view = tx.execute(s -> pets.get(uid));
        assertEquals(2, view.reward()); assertEquals(11, view.food()); assertEquals(2, view.earned());
        assertEquals(0, tx.execute(s -> pets.get(uid)).reward());
    }
    PetService at(String instant) { return new PetService(jdbc, new ObjectMapper(), Clock.fixed(Instant.parse(instant), ZoneId.of("Asia/Seoul"))); }
    PetService.View care(PetService service, String action) { return tx.execute(s -> service.care(uid, new PetService.CareInput(action))); }
    @Test void careStatesFollowTouchDustBathAndANightWithTheLightsOff() {
        var start = tx.execute(s -> pets.get(uid)); // 2026-11-11 07:00 KST
        assertEquals(2, start.warmth()); assertEquals(3, start.clean()); assertEquals(3, start.energy());
        assertFalse(start.bathed()); assertNull(start.lightsOff()); assertFalse(start.glow());
        for (String action : List.of("hug", "tickle", "talk", "hug")) care(pets, action);
        assertEquals(4, tx.execute(s -> pets.get(uid)).warmth());
        assertEquals(4, care(pets, "dust").clean());
        assertTrue(care(pets, "bath").bathed());
        assertThrows(Exception.class, () -> care(pets, "bath"));
        assertThrows(Exception.class, () -> care(pets, "lightsOff"), "7 a.m. is not night");
        assertThrows(Exception.class, () -> care(pets, "fly"));
        // 23:00 the same day: lights off for the night.
        var night = at("2026-11-11T14:00:00Z");
        assertEquals(Boolean.TRUE, care(night, "lightsOff").lightsOff());
        // 08:00 next morning: warmth halves, one dust returns, energy is full, and the day is settled only once.
        var morning = at("2026-11-11T23:00:00Z");
        var next = tx.execute(s -> morning.get(uid));
        assertEquals(2, next.warmth()); assertEquals(3, next.clean()); assertEquals(4, next.energy());
        assertFalse(next.bathed()); assertNull(next.lightsOff());
        assertEquals(2, tx.execute(s -> morning.get(uid)).warmth());
        // Filling all three once that day adds exactly one growth point.
        care(morning, "hug"); care(morning, "talk");
        int before = tx.execute(s -> morning.get(uid)).xp();
        var glowing = care(morning, "dust");
        assertTrue(glowing.glow()); assertEquals(before + 1, glowing.xp());
        assertEquals(before + 1, care(morning, "tickle").xp());
        // Two days away without lights off: nothing is lost but the states are low, never negative.
        var later = tx.execute(s -> at("2026-11-13T23:00:00Z").get(uid));
        assertEquals(1, later.warmth()); assertEquals(2, later.clean()); assertEquals(2, later.energy());
    }
    @Test void lightsChosenAfterMidnightSetTodaysEnergyDirectly() {
        tx.execute(s -> pets.get(uid));
        var lateNight = at("2026-11-11T16:30:00Z"); // 2026-11-12 01:30 KST, the day has already rolled over
        assertEquals(2, tx.execute(s -> lateNight.get(uid)).energy());
        var off = care(lateNight, "lightsOff");
        assertEquals(4, off.energy()); assertEquals(Boolean.TRUE, off.lightsOff());
        var on = care(lateNight, "lightsOn");
        assertEquals(2, on.energy()); assertEquals(Boolean.FALSE, on.lightsOff());
    }
    @Test void snackIsOncePerDayAndNeverCountsAsAMeal() throws Exception {
        var start = tx.execute(s -> pets.get(uid));
        assertFalse(start.snacked());
        int succeeded = 0;
        try (var pool = Executors.newFixedThreadPool(2)) {
            var taps = pool.invokeAll(List.<java.util.concurrent.Callable<PetService.View>>of(
                () -> tx.execute(s -> pets.snack(uid)), () -> tx.execute(s -> pets.snack(uid))));
            for (var tap : taps) { try { tap.get(); succeeded++; } catch (java.util.concurrent.ExecutionException expected) { /* 두 번째는 거절 */ } }
        }
        assertEquals(1, succeeded);
        var after = tx.execute(s -> pets.get(uid));
        assertEquals(start.food() - 1, after.food()); assertEquals(start.xp() + 1, after.xp());
        assertEquals(start.meals(), after.meals()); assertEquals(start.points(), after.points());
        assertTrue(after.snacked());
        assertThrows(Exception.class, () -> tx.execute(s -> pets.snack(uid)));
        // An empty pantry refuses the snack and leaves today's one snack unused.
        String other = UUID.randomUUID().toString();
        jdbc.sql("INSERT INTO users(id,nick,role,is_anonymous) VALUES (?,'other','user',false)").param(other).update();
        tx.execute(s -> pets.get(other));
        jdbc.sql("UPDATE user_pets SET food=0 WHERE user_id=?").param(other).update();
        assertThrows(Exception.class, () -> tx.execute(s -> pets.snack(other)));
        assertFalse(tx.execute(s -> pets.get(other)).snacked());
    }
    @Test void repeatedFeedClicksUseCompareAndSet() {
        var click = new PetService.FeedInput(date, 0);
        var first = tx.execute(s -> pets.feed(uid, click));
        var duplicate = tx.execute(s -> pets.feed(uid, click));
        assertEquals(8, first.food()); assertEquals(first, duplicate);
    }
    @Test void notebookRoundtripPreservesFormAndDeletionCannotFarmRewards() {
        write();
        var memos = records.load(uid).memos();
        tx.executeWithoutResult(s -> records.replaceMemos(uid, memos));
        assertEquals(full, tx.execute(s -> pets.get(uid)).answers());
        tx.executeWithoutResult(s -> records.replaceMemos(uid, List.of()));
        assertNull(tx.execute(s -> pets.get(uid)).answers().note());
        assertEquals(0, write().reward());
        assertEquals(14, tx.execute(s -> pets.get(uid)).food());
    }
    @Test void rollbackCannotPayForAnUnsavedDiaryAndOwnersStayIsolated() {
        tx.executeWithoutResult(s -> { pets.journal(uid, new PetService.JournalInput(date, full)); s.setRollbackOnly(); });
        assertEquals(9, tx.execute(s -> pets.get(uid)).food());
        assertTrue(records.load(uid).memos().isEmpty());
        write();
        String other = UUID.randomUUID().toString();
        jdbc.sql("INSERT INTO users(id,nick,role,is_anonymous) VALUES (?,'other','user',false)").param(other).update();
        assertNull(tx.execute(s -> pets.get(other)).answers().note());
        assertEquals(9, tx.execute(s -> pets.get(other)).food());
    }
    int ledger(String like) {
        return jdbc.sql("SELECT COALESCE(SUM(amount), 0) FROM pet_point_ledger WHERE user_id = ? AND event_key LIKE ?").param(uid).param(like).query(Integer.class).single();
    }
    @Test void todaysChoresArePickedOnceAndFinishingAllPaysOnce() {
        var start = tx.execute(s -> pets.get(uid));
        assertEquals(3, start.tasks().size());
        assertEquals("record", start.tasks().get(0).id());
        assertTrue(start.tasks().stream().noneMatch(PetService.Task::done));
        assertFalse(start.tasksRewarded());
        PetService.View last = start;
        for (var task : start.tasks()) {
            assertFalse(last.tasksRewarded());
            last = switch (task.id()) {
                case "record" -> write();
                case "snack" -> tx.execute(s -> pets.snack(uid));
                default -> care(pets, task.id());
            };
        }
        assertTrue(last.tasks().stream().allMatch(PetService.Task::done));
        assertTrue(last.tasksRewarded());
        assertEquals(PetDays.TASK_POINTS, ledger("tasks:%"));
        // 같은 날 다시 열어도 할 일은 그대로, 더 해도 다시 주지 않는다
        var again = tx.execute(s -> pets.get(uid));
        assertEquals(start.tasks().stream().map(PetService.Task::id).toList(), again.tasks().stream().map(PetService.Task::id).toList());
        care(pets, "hug"); write();
        assertEquals(PetDays.TASK_POINTS, ledger("tasks:%"));
        assertEquals(last.xp(), tx.execute(s -> pets.get(uid)).xp());
    }
    @Test void weatherBookRecordsEachSkyOnceAndPaysOnce() {
        var first = tx.execute(s -> pets.get(uid));
        assertNotNull(first.sky());
        var entry = first.sky().weather() + "-" + first.sky().land();
        assertTrue(PetDays.WEATHERS.contains(entry));
        assertTrue(first.weatherSeen().contains(entry));
        assertTrue(first.newWeather().contains(entry));
        var second = tx.execute(s -> pets.get(uid));
        assertTrue(second.newWeather().isEmpty());
        assertEquals(first.weatherSeen(), second.weatherSeen());
        assertEquals(first.newWeather().size() * PetDays.WEATHER_POINTS, ledger("weather:%"));
        // 다른 날의 하늘은 새 칸이 될 수 있고, 이미 본 칸은 다시 주지 않는다
        var later = at("2026-11-20T03:00:00Z");
        var other = tx.execute(s -> later.get(uid));
        assertEquals(other.weatherSeen().size() * PetDays.WEATHER_POINTS, ledger("weather:%"));
    }
    PetService.View put(String item, int x, int y) { return tx.execute(s -> pets.decorate(uid, new PetService.DecorInput(item, x, y, null))); }
    @Test void furnitureIsBoughtOnceAndMovedFreelyPerHome() {
        tx.execute(s -> pets.get(uid));
        jdbc.sql("UPDATE user_pets SET visit_points=100, xp=60 WHERE user_id=?").param(uid).update();
        // 없는 가구, 놓을 곳 없는 요청은 거절하고 포인트도 그대로
        assertThrows(Exception.class, () -> put("sofa", 200, 300));
        assertThrows(Exception.class, () -> tx.execute(s -> pets.decorate(uid, new PetService.DecorInput("rug", null, null, null))));
        var placed = put("rug", 240, 520);
        assertEquals(55, placed.points()); assertEquals(List.of(new PetService.Placed("rug", 240, 520)), placed.placed());
        assertEquals(List.of("rug"), placed.ownedFurniture()); assertEquals(-45, ledger("furniture:%"));
        assertEquals(PetDecor.ITEMS, placed.furniture());
        // 옮기면 다시 사지 않고, 화면 밖은 보이는 상자 안으로 맞춘다
        var moved = put("rug", -40, 999);
        assertEquals(55, moved.points());
        assertEquals(List.of(new PetService.Placed("rug", PetDecor.X_MIN, PetDecor.Y_MAX)), moved.placed());
        // 포인트가 모자라면 사지도 놓지도 않는다
        assertEquals(15, put("cat", 120, 480).points());
        assertThrows(Exception.class, () -> put("record", 300, 400));
        var after = tx.execute(s -> pets.get(uid));
        assertEquals(15, after.points()); assertEquals(List.of("cat", "rug"), after.placed().stream().map(PetService.Placed::item).toList()); // 위에서 아래로
        // 넣어 두면 방에서만 빠지고 산 가구는 남는다
        var stored = tx.execute(s -> pets.decorate(uid, new PetService.DecorInput("cat", null, null, true)));
        assertEquals(List.of("rug"), stored.placed().stream().map(PetService.Placed::item).toList());
        assertEquals(Set.of("rug", "cat"), Set.copyOf(stored.ownedFurniture()));
        // 공간마다 따로 꾸미고, 산 가구는 다른 공간에도 그냥 놓는다
        jdbc.sql("UPDATE user_pets SET visit_points=60 WHERE user_id=?").param(uid).update();
        var attic = tx.execute(s -> pets.home(uid, new PetService.HomeInput(1)));
        assertEquals(1, attic.homeId()); assertTrue(attic.placed().isEmpty());
        assertEquals(0, put("cat", 200, 300).points());
        assertEquals(List.of("rug"), tx.execute(s -> pets.home(uid, new PetService.HomeInput(0))).placed().stream().map(PetService.Placed::item).toList());
        assertEquals(-85, ledger("furniture:%"));
    }
    @Test void oneHomeHoldsAtMostTwelvePieces() {
        tx.execute(s -> pets.get(uid));
        jdbc.sql("UPDATE user_pets SET visit_points=5000 WHERE user_id=?").param(uid).update();
        var ids = PetDecor.ITEMS.stream().map(PetDecor.Item::id).toList();
        for (int i = 0; i < PetDecor.MAX_PER_HOME; i++) put(ids.get(i), 100 + i * 20, 300 + i * 20);
        assertThrows(Exception.class, () -> put(ids.get(PetDecor.MAX_PER_HOME), 200, 400));
        // 이미 놓인 것은 옮길 수 있다
        assertEquals(PetDecor.MAX_PER_HOME, put(ids.get(0), 300, 500).placed().size());
    }
    /** V47 의 자리 다섯에 놓아 둔 가구는 V49 에서 그 자리의 가운데로 옮겨 적힌다 */
    @Test void oldRoomsKeepTheirPlacementsAndSkipTheFirstMeeting() {
        String old = "moru_old_" + UUID.randomUUID().toString().replace("-", "");
        var ds = new DriverManagerDataSource(System.getenv("SOROW_TEST_DATABASE_URL") + "?currentSchema=" + old, "sorow_test", "");
        try {
            Flyway.configure().dataSource(ds).schemas(old).defaultSchema(old).locations("classpath:db/migration").target("48").load().migrate();
            var db = JdbcClient.create(ds);
            String oldUser = UUID.randomUUID().toString(); // 마이그레이션의 예시 글이 u1 같은 id 를 이미 쓴다
            db.sql("INSERT INTO users(id,nick,role,is_anonymous) VALUES (?,?,?,false)").param(oldUser).param("old").param("user").update();
            db.sql("INSERT INTO user_pets(user_id, meal_date, home_id, xp) VALUES (?, CURRENT_DATE, 2, 0)").param(oldUser).update();
            db.sql("INSERT INTO pet_owned_homes(user_id, home_id) VALUES (?, 2)").param(oldUser).update();
            for (var item : List.of("frame", "heart", "ivy")) db.sql("INSERT INTO pet_furniture(user_id,item) VALUES (?,?)").param(oldUser).param(item).update();
            for (var row : List.of(List.of("0", "wallL", "frame"), List.of("0", "bedL", "heart"), List.of("2", "hang", "ivy")))
                db.sql("INSERT INTO pet_decor(user_id,home_id,slot,item) VALUES (?,?,?,?)").param(oldUser).param(Integer.parseInt(row.get(0))).param(row.get(1)).param(row.get(2)).update();
            Flyway.configure().dataSource(ds).schemas(old).defaultSchema(old).locations("classpath:db/migration").load().migrate();
            var upgraded = db.sql("SELECT encounter_stage, home_id, xp FROM user_pets WHERE user_id=?")
                .param(oldUser).query((rs, i) -> List.of(rs.getString(1), rs.getString(2), rs.getString(3))).single();
            assertEquals(List.of("complete", "2", "0"), upgraded);
            assertEquals(List.of(2), db.sql("SELECT home_id FROM pet_owned_homes WHERE user_id=?").param(oldUser).query(Integer.class).list());
            var rows = db.sql("SELECT home_id, item, x, y FROM pet_decor ORDER BY home_id, item")
                .query((rs, i) -> rs.getInt("home_id") + ":" + rs.getString("item") + "@" + rs.getInt("x") + "," + rs.getInt("y")).list();
            assertEquals(List.of("0:frame@100,300", "0:heart@136,493", "2:ivy@300,260"), rows);
        } finally {
            JdbcClient.create(ds).sql("DROP SCHEMA IF EXISTS " + old + " CASCADE").update();
        }
    }
}
